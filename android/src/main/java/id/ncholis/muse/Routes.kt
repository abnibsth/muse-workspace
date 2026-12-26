package id.ncholis.muse

import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URL
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.Executor
import javax.net.ssl.HttpsURLConnection
import kotlin.coroutines.resume

internal data class Exit(val ip: String, val country: String)

internal fun readTrace(text: String): Exit? {
    fun field(name: String) = text.lineSequence().firstOrNull { it.startsWith("$name=") }
        ?.substringAfter('=')?.trim()?.ifEmpty { null }
    return Exit(field("ip") ?: return null, field("loc") ?: return null)
}

/** `null` berarti jalur boleh dibuka. */
internal fun exitProblem(exit: Exit?, country: String): String? = when {
    exit == null -> "Jalur tidak tersambung, jadi Muse tidak dibuka."
    country.isNotEmpty() && exit.country != country ->
        "Jalur keluar dari ${exit.country}, bukan $country, jadi Muse tidak dibuka."
    else -> null
}

/** Isian dialog menjadi jalur. Password kosong memakai yang lama, hanya untuk proxy dan username yang sama. */
internal fun proxyRoute(address: String, user: String, password: String, country: String, old: RouteConfig?): RouteConfig? {
    val value = address.trim()
    val name = user.trim()
    val code = country.trim().uppercase()
    if (code.isNotEmpty() && !Regex("[A-Z]{2}").matches(code)) return null
    val same = name.isNotEmpty() && old != null && old.kind == Kind.Proxy && old.value == value && old.user == name
    val secret = password.ifEmpty { if (same) old!!.password else "" }
    if (parseProxy(value, name, secret) == null) return null
    return RouteConfig(Kind.Proxy, value, name, secret, code)
}

/**
 * Jalur internet tiap akun, satu yang aktif pada satu waktu. WebView hanya mengenal satu proxy untuk seluruh
 * aplikasi, jadi berpindah jalur berarti menutup halaman akun lain lebih dulu.
 * Tanpa jalur khusus, perantara tidak pernah dinyalakan. Hanya dipakai dari utas utama, kecuali [allowed].
 */
internal object Routes {
    // Halaman yang ditutup masih mengirim sinyal perpisahan. Selama jeda ini perantara menolaknya.
    private const val SETTLE = 4000L

    private lateinit var prefs: SharedPreferences
    private val lock = Mutex()
    private val main = Executor { Handler(Looper.getMainLooper()).post(it) }
    private val configs = mutableStateMapOf<String, RouteConfig>()
    private val sessions: MutableSet<Session> = Collections.newSetFromMap(WeakHashMap())
    private val profiles = mutableSetOf<String>()
    private var overridden = false
    private var dirty = false
    @Volatile private var relay: Relay? = null

    /** `null` berarti semua jalur tertutup. */
    var active by mutableStateOf<RouteConfig?>(null)
        private set
    /** Berubah setelah ada halaman yang ditutup, supaya pemiliknya membuangnya. */
    var revision by mutableIntStateOf(0)
        private set

    val supported get() = listOf(WebViewFeature.MULTI_PROFILE, WebViewFeature.PROXY_OVERRIDE,
        WebViewFeature.DOCUMENT_START_SCRIPT).all { WebViewFeature.isFeatureSupported(it) }

    fun init(store: SharedPreferences) {
        if (::prefs.isInitialized) return
        prefs = store
        if (prefs.all.keys.none { it.startsWith("route-") }) active = RouteConfig()
    }

    fun custom(id: String) = prefs.contains("route-$id")

    /** `null` berarti rusak atau belum dibaca. */
    fun config(id: String): RouteConfig? = if (custom(id)) configs[id] else RouteConfig()

    fun label(id: String) = if (!custom(id)) "" else
        configs[id]?.let { "Proxy ${it.country}".trim() } ?: "Jalur khusus"

    fun allowed(id: String): Boolean = MuseVpn.allowed() && active.let { it != null && it == config(id) }

    /** Untuk unduhan di luar WebView. `null` berarti tidak ada perantara. */
    fun proxy(): Proxy? = relay?.let { Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", it.port)) }

    fun register(session: Session) {
        sessions += session
        profiles += session.profile
        dirty = true
    }

    suspend fun load() {
        val missing = prefs.all.keys.filter { it.startsWith("route-") }.map { it.removePrefix("route-") } - configs.keys
        if (missing.isEmpty()) return
        val found = withContext(Dispatchers.IO) { missing.associateWith { prefs.route(it) } }
        found.forEach { (id, route) -> if (route != null) configs[id] = route }
    }

    /** Memastikan jalur akun ini yang aktif. Menghasilkan pesan bila gagal; jalur lalu tetap tertutup. */
    suspend fun use(id: String): String? {
        if (allowed(id)) return null
        return lock.withLock {
            load()
            val target = config(id) ?: return "Pengaturan jalur akun ini tidak terbaca. Atur ulang jalurnya."
            if (!MuseVpn.allowed()) return "Sambungkan VPN untuk membuka Muse."
            if (target == active) return null
            if (sessions.any { it.sending }) return "Tunggu pesan selesai dikirim."
            if (relay == null && target.kind == Kind.Inherit) {
                active = target
                return null
            }
            if (!supported) return "Perbarui Android System WebView untuk memakai jalur ini."
            try { switch(target) } finally { revision++ }
        }
    }

    private suspend fun switch(target: RouteConfig): String? {
        active = null
        val relay = relay ?: withContext(Dispatchers.IO) { Relay() }.also { relay = it }
        relay.block()
        if (!overridden) {
            suspendCancellableCoroutine<Unit> { c ->
                ProxyController.getInstance().setProxyOverride(
                    ProxyConfig.Builder().addProxyRule("127.0.0.1:${relay.port}").build(), main) { if (c.isActive) c.resume(Unit) }
            }
            overridden = true
        }
        workers(null)
        sessions.filter { config(it.profile) != target }.forEach { it.retire() }
        if (dirty) {
            delay(SETTLE)
            dirty = false
        }
        val upstream = when (target.kind) {
            Kind.Inherit -> Upstream.Direct()
            Kind.Proxy -> parseProxy(target.value, target.user, target.password)
            else -> null
        } ?: return "Jalur ini belum didukung. Atur ulang jalurnya."
        if (target.kind != Kind.Inherit) exitProblem(exit(upstream), target.country)?.let { return it }
        if (!MuseVpn.allowed()) return "Sambungkan VPN untuk membuka Muse."
        relay.open(upstream)
        dirty = true
        workers(target)
        active = target
        return null
    }

    /** Service worker bisa hidup lebih lama daripada halamannya, jadi jaringannya diblokir per profil. */
    private fun workers(open: RouteConfig?) {
        if (!supported) return
        for (id in profiles) {
            val name = if (id == "default") Profile.DEFAULT_PROFILE_NAME else id
            ProfileStore.getInstance().getProfile(name)?.serviceWorkerController?.serviceWorkerWebSettings
                ?.blockNetworkLoads = open == null || config(id) != open
        }
    }

    /** IP dan negara yang terlihat dari ujung jalur. Memakai perantara sendiri, jadi halaman Muse tetap tertutup. */
    suspend fun exit(upstream: Upstream): Exit? = coroutineScope {
        val relay = withContext(Dispatchers.IO) { Relay() }
        try {
            relay.open(upstream)
            val answer = async(Dispatchers.IO) {
                runCatching {
                    val connection = URL("https://www.cloudflare.com/cdn-cgi/trace").openConnection(
                        Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", relay.port))) as HttpsURLConnection
                    connection.connectTimeout = 15000
                    connection.readTimeout = 15000
                    try {
                        connection.inputStream.use { readTrace(it.reader().readText()) }
                    } finally { connection.disconnect() }
                }.getOrNull()
            }
            withTimeoutOrNull(20000) { answer.await() }
        } finally {
            relay.close()
        }
    }

    /** Menyimpan jalur. Halaman akun ini ditutup lebih dulu, selagi jalur lamanya masih terbuka. */
    suspend fun save(id: String, route: RouteConfig): String? = lock.withLock {
        load()
        if (config(id) == route) return null
        val mine = sessions.filter { it.profile == id }
        if (mine.any { it.sending }) return "Tunggu pesan selesai dikirim."
        mine.forEach { it.retire() }
        revision++
        if (!withContext(Dispatchers.IO) { prefs.saveRoute(id, route) }) return "Jalur belum tersimpan. Coba lagi."
        if (route.kind == Kind.Inherit) configs.remove(id) else configs[id] = route
        workers(active)
        null
    }

    /** Menutup semua jalur, misalnya saat VPN putus. */
    fun close() {
        val relay = relay ?: return
        active = null
        relay.block()
    }

    /** Dipanggil sebelum akun dihapus. */
    fun forget(id: String) {
        if (custom(id) && active == config(id)) close()
        configs.remove(id)
    }
}
