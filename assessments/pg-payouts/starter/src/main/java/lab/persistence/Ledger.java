package lab.persistence;

import lab.domain.SaleLine;
import java.util.List;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;

@Repository
public class Ledger {
    private final JdbcTemplate db;

    public Ledger(JdbcTemplate db) { this.db = db; }

    public boolean exists(String merchant, boolean lock) {
        String sql = "SELECT code FROM merchant WHERE code = ?" + (lock ? " FOR UPDATE" : "");
        return !db.queryForList(sql,String.class,merchant).isEmpty();
    }

    public List<SaleLine> lines(String merchant) {
        return db.query("SELECT * FROM statement_line WHERE merchant=? ORDER BY id",
            DataClassRowMapper.newInstance(SaleLine.class), merchant);
    }

    public int transferred(String merchant) {
        return db.queryForObject("SELECT COALESCE(SUM(cents),0) FROM payout WHERE merchant=?",Integer.class,merchant);
    }

    public String owner(String reference) {
        return db.queryForList("SELECT merchant FROM payout WHERE reference=?",String.class,reference)
            .stream().findFirst().orElse(null);
    }

    public void release(String merchant, int cents, String reference) {
        db.update("INSERT INTO payout(reference,merchant,cents) VALUES(?,?,?)", reference, merchant, cents);
        db.update("UPDATE sale SET state='PAID' WHERE merchant=? AND state <> 'PAID'",merchant);
    }
}
