package lab.persistence;

import lab.domain.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;

@Repository
public class ReturnsRepository {
    private final JdbcTemplate db;
    private final RowMapper<OrderLine> order = DataClassRowMapper.newInstance(OrderLine.class);
    private final RowMapper<Receipt> receipt = DataClassRowMapper.newInstance(Receipt.class);

    public ReturnsRepository(JdbcTemplate db) { this.db = db; }

    public List<OrderLine> orders() {
        return db.query("SELECT * FROM order_line ORDER BY id", order);
    }

    public Optional<OrderLine> lock(long id) {
        return db.query("SELECT * FROM order_line WHERE id = ? FOR UPDATE", order, id)
            .stream().findFirst();
    }

    public List<Receipt> history(long id) {
        return db.query("SELECT * FROM receipt WHERE line_id <= ? ORDER BY created_at, request_id", receipt, id);
    }

    public Optional<Receipt> find(String requestId) {
        return db.query("SELECT * FROM receipt WHERE request_id = ?", receipt, requestId)
            .stream().findFirst();
    }

    public void save(Receipt r) {
        db.update("UPDATE order_line SET returned = returned + ? WHERE id = ?", r.units(), r.lineId());
        db.update("INSERT INTO receipt(request_id,line_id,units,cents) VALUES(?,?,?,?)",
            r.requestId(), r.lineId(), r.units(), r.cents());
    }
}
