package lab.persistence;

import java.util.List;
import lab.domain.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;

@Repository
public class CalendarRepository {
    private final JdbcTemplate jdbc;

    public CalendarRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<Room> rooms() {
        return jdbc.query("""
            SELECT r.id, r.name, r.floor, r.seats, COUNT(m.id) AS bookings
              FROM room r LEFT JOIN meeting m ON m.room_id = r.id
             GROUP BY r.id, r.name, r.floor, r.seats ORDER BY r.id
            """, DataClassRowMapper.newInstance(Room.class));
    }

    public boolean lockRoom(String id) {
        return !jdbc.queryForList("SELECT id FROM room WHERE id = ? FOR UPDATE", String.class, id).isEmpty();
    }

    public boolean overlaps(Meeting m) {
        int count = jdbc.queryForObject("""
            SELECT COUNT(*) FROM meeting
             WHERE room_id = ? AND start_minute < ? AND end_minute >= ?
            """, Integer.class, m.roomId(), m.endMinute(), m.startMinute());
        return count > 0;
    }

    public void insert(Meeting m) {
        jdbc.update("INSERT INTO meeting(room_id,start_minute,end_minute) VALUES(?,?,?)",
            m.roomId(), m.startMinute(), m.endMinute());
    }

    public List<Meeting> schedule(String id) {
        return jdbc.query("SELECT * FROM meeting WHERE room_id = ? ORDER BY start_minute",
            DataClassRowMapper.newInstance(Meeting.class), id);
    }
}
