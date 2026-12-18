package lab.persistence;

import lab.domain.*;
import java.util.*;
import org.springframework.stereotype.Repository;
import org.springframework.jdbc.core.*;

@Repository
public class RosterRepository {
    private final JdbcTemplate db;
    private final RowMapper<Booking> mapper = DataClassRowMapper.newInstance(Booking.class);

    public RosterRepository(JdbcTemplate db) { this.db = db; }

    public Optional<Booking> find(int id) {
        return db.query("SELECT * FROM booking WHERE id=?",mapper,id).stream().findFirst();
    }

    public void lock(String code) {
        db.queryForList("SELECT code FROM workshop WHERE code=? FOR UPDATE",code);
    }

    public Optional<Booking> firstWaiting(String code) {
        return db.query("""
          SELECT * FROM booking WHERE workshop=? AND status='WAITING'
          ORDER BY queued_at, priority DESC, id LIMIT 1 FOR UPDATE
          """,mapper,code).stream().findFirst();
    }

    public void change(int id,String status) {
        db.update("UPDATE booking SET status=? WHERE id=?", status,id);
        db.update("INSERT INTO audit(booking_id,action) VALUES(?,?)", id,status);
    }

    public Optional<Roster> snapshot(String code) {
        var entries = db.query("SELECT * FROM booking WHERE workshop=? ORDER BY id",mapper,code);
        int changes = db.queryForObject("""
          SELECT COUNT(*) FROM audit a JOIN booking b ON b.id=a.booking_id WHERE b.workshop=?
          """,Integer.class,code);
        return db.query("SELECT * FROM occupancy WHERE code=?", (rs,n)-> new Roster(
            code,rs.getString("title"),rs.getInt("capacity"),rs.getInt("occupied"),
            rs.getInt("waiting"),changes,entries),code).stream().findFirst();
    }
}
