package local.stratalive;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.util.UUID;

@SpringBootApplication
public class App {
  public static void main(String[] args) { SpringApplication.run(App.class, args); }
  @Bean CommandLineRunner seedAdmin(JdbcTemplate db, PasswordEncoder passwords,
      @org.springframework.beans.factory.annotation.Value("${app.admin-email}") String email,
      @org.springframework.beans.factory.annotation.Value("${app.admin-password}") String password) {
    return args -> {
      if (db.queryForObject("select count(*) from users where email=?", Integer.class, email)==0)
        db.update("insert into users(id,email,display_name,password_hash,role) values (?,?,?,?,?)",
          UUID.randomUUID(), email, "Local Admin", passwords.encode(password), "ADMIN");
    };
  }
}
