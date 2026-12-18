package lab;

import java.util.*;
import javax.sql.DataSource;
import org.springframework.boot.web.context.WebServerInitializedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.web.bind.annotation.*;

@RestController
class Workbench {
    private final JdbcTemplate db;
    private final DataSource source;
    Workbench(JdbcTemplate db, DataSource source) { this.db = db; this.source = source; }

    @EventListener
    void bound(WebServerInitializedEvent e) {
        System.out.println("LAB_BOUND=" + e.getWebServer().getPort());
    }

    @GetMapping("/_lab/tables")
    Map<String,Object> tables() {
        Map<String,Object> result = new LinkedHashMap<>();
        for (String name : db.queryForList(
          "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name",
          String.class)) {
            if (name.matches("[a-z_]+"))
                result.put(name, db.queryForList("SELECT * FROM " + name + " ORDER BY 1 LIMIT 100"));
        }
        return result;
    }

    @PostMapping("/_lab/fixture")
    void reset(@RequestHeader("X-Lab-Fixture") String token) {
        if (!token.equals(System.getenv("LAB_TEST_TOKEN"))) throw new IllegalArgumentException();
        db.execute("DROP SCHEMA public CASCADE");
        db.execute("CREATE SCHEMA public");
        new ResourceDatabasePopulator(new ClassPathResource("schema.sql"),
            new ClassPathResource("data.sql")).execute(source);
    }
}
