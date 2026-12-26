package id.ncholis.muse

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

/** Menampilkan [content] hanya setelah jalur akun ini aktif. */
@Composable
internal fun ColumnScope.RouteGate(id: String, name: String, close: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    if (Routes.allowed(id)) {
        content()
        return
    }
    var attempt by remember(id) { mutableIntStateOf(0) }
    var problem by remember(id) { mutableStateOf<String?>(null) }
    var editing by remember(id) { mutableStateOf(false) }
    LaunchedEffect(id, attempt) {
        problem = null
        problem = Routes.use(id)
    }
    BackHandler(onBack = close)
    Column(Modifier.weight(1f).fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally) {
        val message = problem
        if (message == null) {
            LinearProgressIndicator(Modifier.fillMaxWidth())
            Text("Berpindah ke jalur $name…", Modifier.padding(vertical = 16.dp), style = MaterialTheme.typography.titleMedium)
        } else {
            Text(message, Modifier.padding(bottom = 16.dp), style = MaterialTheme.typography.titleMedium)
            Button({ attempt++ }) { Text("Coba lagi") }
            OutlinedButton({ editing = true }) { Text("Atur jalur") }
        }
        TextButton(close) { Text("Batal") }
    }
    if (editing) RouteDialog(id, name) { saved ->
        editing = false
        if (saved) attempt++
    }
}

@Composable
internal fun RouteDialog(id: String, name: String, close: (saved: Boolean) -> Unit) {
    var loaded by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { Routes.load(); loaded = true }
    if (!loaded) return
    val old = remember { Routes.config(id) }
    val scope = rememberCoroutineScope()
    var custom by remember { mutableStateOf(old?.kind == Kind.Proxy) }
    var address by remember { mutableStateOf(old?.value.orEmpty()) }
    var user by remember { mutableStateOf(old?.user.orEmpty()) }
    var password by remember { mutableStateOf("") }
    var country by remember { mutableStateOf(old?.country.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf("") }
    val route = if (custom) proxyRoute(address, user, password, country, old) else RouteConfig()
    val small = MaterialTheme.typography.bodySmall
    AlertDialog({ if (!busy) close(false) }, title = { Text("Jalur “$name”") }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(false to "Ikut jalur umum", true to "Proxy khusus").forEach { (value, label) ->
                Row(Modifier.fillMaxWidth().clickable(enabled = !busy && (!value || Routes.supported)) { custom = value; result = "" },
                    verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(custom == value, null, Modifier.padding(12.dp), enabled = !value || Routes.supported)
                    Text(label)
                }
            }
            if (!Routes.supported) Text("Perbarui Android System WebView untuk memakai proxy.", style = small)
            if (custom) {
                OutlinedTextField(address, { address = it; result = "" }, singleLine = true, enabled = !busy,
                    label = { Text("Alamat proxy") }, placeholder = { Text("socks5://host:port") },
                    supportingText = { Text("socks5:// atau http://") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                OutlinedTextField(user, { user = it; result = "" }, singleLine = true, enabled = !busy,
                    label = { Text("Username (opsional)") },
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false))
                OutlinedTextField(password, { password = it; result = "" }, singleLine = true, enabled = !busy,
                    label = { Text("Password (opsional)") }, visualTransformation = PasswordVisualTransformation(),
                    supportingText = { if (old?.password?.isNotEmpty() == true) Text("Kosongkan untuk memakai yang lama.") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                OutlinedTextField(country, { country = it.take(2); result = "" }, singleLine = true, enabled = !busy,
                    label = { Text("Negara (opsional)") }, placeholder = { Text("SG") },
                    supportingText = { Text("Muse tidak dibuka bila negaranya berbeda.") },
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters))
                TextButton({
                    busy = true
                    result = "Menguji jalur…"
                    scope.launch {
                        try {
                            val exit = if (!MuseVpn.allowed()) null
                                else parseProxy(route!!.value, route.user, route.password)?.let { Routes.exit(it) }
                            result = exit?.let { "IP ${it.ip} · ${it.country}" } ?: "Jalur tidak tersambung. Periksa alamat, username, dan password."
                        } finally { busy = false }
                    }
                }, enabled = route != null && !busy) { Text("Uji jalur") }
                Text("Panggilan suara dan video Muse tidak berfungsi lewat proxy.", style = small)
            }
            if (result.isNotEmpty()) Text(result, style = MaterialTheme.typography.bodyMedium)
        }
    }, dismissButton = { TextButton({ close(false) }, enabled = !busy) { Text("Batal") } },
        confirmButton = { Button({
            busy = true
            scope.launch {
                try {
                    val problem = Routes.save(id, route!!)
                    if (problem == null) close(true) else result = problem
                } finally { busy = false }
            }
        }, enabled = route != null && !busy) { Text("Simpan") } })
}
