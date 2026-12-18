package lab;

import java.util.*;
import javax.sql.DataSource;
import org.springframework.boot.web.context.WebServerInitializedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.web.bind.annotation.*;

// Compiled by the lab only. The standalone applications contain no workbench routes.
@RestController
class Workbench {
    private final JdbcTemplate db;
    private final DataSource source;

    Workbench(JdbcTemplate db, DataSource source) {
        this.db = db;
        this.source = source;
    }

    @EventListener
    void bound(WebServerInitializedEvent event) {
        System.out.println("LAB_BOUND=" + event.getWebServer().getPort());
    }

    @GetMapping("/_lab/tables")
    Map<String,Object> tables() {
        Map<String,Object> result = new LinkedHashMap<>();
        for (String name : db.queryForList(
                "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'PUBLIC' ORDER BY TABLE_NAME",
                String.class)) {
            if (name.matches("[A-Z_]+"))
                result.put(name, db.queryForList("SELECT * FROM " + name + " LIMIT 100"));
        }
        return result;
    }

    @PostMapping("/_lab/fixture")
    void reset(@RequestHeader("X-Lab-Fixture") String token) {
        if (!token.equals(System.getenv("LAB_TEST_TOKEN"))) throw new IllegalArgumentException();
        db.execute("DROP ALL OBJECTS");
        new ResourceDatabasePopulator(new ClassPathResource("schema.sql"),
            new ClassPathResource("data.sql")).execute(source);
    }
}
