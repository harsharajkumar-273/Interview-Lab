package lab.persistence;

import lab.domain.Parcel;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;

@Repository
public class ScanLedger {
    private final JdbcTemplate db;
    private final RowMapper<Parcel> mapper = DataClassRowMapper.newInstance(Parcel.class);

    public ScanLedger(JdbcTemplate db) { this.db = db; }

    public List<Parcel> board() {
        return db.query("SELECT * FROM parcel_state ORDER BY code",mapper);
    }

    public Optional<Parcel> snapshot(String code) {
        return db.query("SELECT * FROM parcel_state WHERE code=?",mapper,code).stream().findFirst();
    }

    public void lock(String code) {
        db.queryForList("SELECT code FROM parcel WHERE code=? FOR UPDATE",code);
    }

    public void record(String code, int minute, String status) {
        db.update("INSERT INTO scan(code,minute,status) VALUES(?,?,?)",code,minute,status);
        db.update("UPDATE parcel SET version=version+1 WHERE code=?",code);
    }
}
