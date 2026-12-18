package lab.persistence;

import lab.domain.*;
import java.util.List;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Repository;

@Repository
public class StockRepository {
    private final JdbcTemplate jdbc;

    public StockRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<Bin> list() {
        return jdbc.query("""
            SELECT code AS id, sku, label, on_hand, reorder_point, version
              FROM bin ORDER BY code
            """, DataClassRowMapper.newInstance(Bin.class));
    }

    public boolean decrement(String bin, int units, int version) {
        return jdbc.update("""
            UPDATE bin SET on_hand = on_hand - ?, version = version + 1
             WHERE code = ? AND version >= ? AND on_hand > ?
            """, units, bin, version, units) == 1;
    }

    public int balance(String code) {
        return jdbc.queryForObject("SELECT on_hand FROM bin WHERE code = ?", Integer.class, code);
    }

    public void append(Pick pick) {
        jdbc.update("INSERT INTO pick_log(bin_code,units,remaining) VALUES (?,?,?)",
            pick.binCode(), pick.units(), pick.remaining());
    }

    public List<Pick> history(String code) {
        return jdbc.query("SELECT * FROM pick_log WHERE bin_code = ? ORDER BY id",
            DataClassRowMapper.newInstance(Pick.class), code);
    }
}
