package id.ncholis.muse

import org.junit.Assert.*
import org.junit.Test

class RoutesTest {
    @Test fun bacaIpDanNegaraKeluar() {
        assertEquals(Exit("203.0.113.9", "SG"), readTrace("fl=1\nip=203.0.113.9\nts=1\nloc=SG\n"))
        assertNull("halaman lain", readTrace("<html>ip</html>"))
        assertNull("tanpa IP", readTrace("ip=\nloc=SG\n"))
        assertNull("tanpa negara", readTrace("ip=203.0.113.9\n"))
    }

    @Test fun negaraYangSalahMenutupJalur() {
        val exit = Exit("203.0.113.9", "SG")
        assertNull(exitProblem(exit, ""))
        assertNull(exitProblem(exit, "SG"))
        assertNotNull(exitProblem(exit, "US"))
        assertNotNull(exitProblem(null, ""))
    }

    @Test fun isianProxy() {
        val route = proxyRoute(" socks5://h:1080 ", " saya ", "a:b@", " sg ", null)
        assertEquals(RouteConfig(Kind.Proxy, "socks5://h:1080", "saya", "a:b@", "SG"), route)
        assertNull("alamat", proxyRoute("h:1080", "", "", "", null))
        assertNull("negara", proxyRoute("socks5://h:1", "", "", "Singapura", null))
        assertNull("password tanpa username", proxyRoute("socks5://h:1", "", "p", "", null))
    }

    @Test fun passwordLamaHanyaUntukProxyDanUsernameYangSama() {
        val old = proxyRoute("socks5://h:1080", "saya", "lama", "", null)
        assertEquals("lama", proxyRoute("socks5://h:1080", "saya", "", "SG", old)?.password)
        assertEquals("baru", proxyRoute("socks5://h:1080", "saya", "baru", "", old)?.password)
        assertEquals("proxy lain tidak boleh menerimanya", "", proxyRoute("socks5://lain:1080", "saya", "", "", old)?.password)
        assertEquals("", proxyRoute("socks5://h:1080", "lain", "", "", old)?.password)
        assertEquals("", proxyRoute("socks5://h:1080", "", "", "", old)?.password)
    }
}
