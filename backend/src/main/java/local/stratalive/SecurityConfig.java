package local.stratalive;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import javax.crypto.SecretKey;

@Configuration
public class SecurityConfig {
  private final SecretKey key;
  private final JdbcTemplate db;
  private final StringRedisTemplate redis;
  SecurityConfig(@Value("${app.jwt-secret}") String secret, JdbcTemplate db,StringRedisTemplate redis) {
    this.key=Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)); this.db=db;this.redis=redis;
  }
  String token(UUID id) { return Jwts.builder().subject(id.toString()).id(UUID.randomUUID().toString()).issuedAt(new Date()).expiration(Date.from(Instant.now().plusSeconds(86400))).signWith(key).compact(); }
  String revokedKey(String token) { try { return "revoked:"+java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); } catch(NoSuchAlgorithmException e) { throw new IllegalStateException(e); } }
  UUID parse(String token) {
    if(Boolean.TRUE.equals(redis.hasKey(revokedKey(token)))) throw new IllegalArgumentException("Token revoked");
    return UUID.fromString(Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload().getSubject());
  }
  void revoke(String token) {
    var claims=Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
    Duration remaining=Duration.between(Instant.now(),claims.getExpiration().toInstant());
    if(!remaining.isNegative()&&!remaining.isZero()) redis.opsForValue().set(revokedKey(token),"1",remaining);
  }
  UUID activeUser(String token) {
    UUID id=parse(token);
    var rows=db.queryForList("select id from users where id=? and enabled=true",id);
    if(rows.isEmpty()) throw new IllegalArgumentException("Account disabled");
    return id;
  }
  @Bean PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(); }
  @Bean SecurityFilterChain chain(HttpSecurity http) throws Exception {
    return http.csrf(c->c.disable()).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
      .authorizeHttpRequests(a->a.dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll().requestMatchers("/actuator/health","/api/auth/**","/api/streams","/api/streams/*","/api/streams/*/chat","/api/videos","/api/videos/*","/api/videos/*/content","/api/internal/srs/**","/ws/**").permitAll().anyRequest().authenticated())
      .addFilterBefore(new OncePerRequestFilter() {
        @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain) throws ServletException,IOException {
          String header=request.getHeader("Authorization");
          if(header!=null && header.startsWith("Bearer ")) try {
            UUID id=parse(header.substring(7));
            var rows=db.queryForList("select id,role,enabled from users where id=?",id);
            if(!rows.isEmpty() && Boolean.TRUE.equals(rows.getFirst().get("enabled"))) {
              String role=(String)rows.getFirst().get("role");
              SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(id,null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));
            }
          } catch(Exception ignored) {}
          chain.doFilter(request,response);
        }
      }, UsernamePasswordAuthenticationFilter.class).build();
  }
}
