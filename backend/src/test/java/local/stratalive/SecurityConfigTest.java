package local.stratalive;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SecurityConfigTest {
  @Test void tokensRoundTripAndRejectTampering() {
    var redis=mock(StringRedisTemplate.class);
    var security=new SecurityConfig("a-local-test-secret-with-more-than-thirty-two-bytes-123456",mock(JdbcTemplate.class),redis);
    UUID id=UUID.randomUUID();
    String token=security.token(id);
    assertEquals(id,security.parse(token));
    when(redis.hasKey(anyString())).thenReturn(true);
    assertThrows(Exception.class,()->security.parse(token));
    when(redis.hasKey(anyString())).thenReturn(false);
    assertThrows(Exception.class,()->security.parse(token+"broken"));
  }
}

