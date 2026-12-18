package lab.web;

import lab.domain.*;
import lab.service.PickingService;
import lab.persistence.StockRepository;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/bins")
public class PickingController {
    private final StockRepository stock;
    private final PickingService picking;

    public PickingController(StockRepository stock, PickingService picking) {
        this.stock = stock;
        this.picking = picking;
    }

    public record Scan(int units, int version) {}

    @GetMapping
    public List<Bin> list() { return stock.list(); }

    @GetMapping("/{code}/picks")
    public List<Pick> log(@PathVariable String code) { return stock.history(code); }

    @PostMapping("/{code}/picks")
    public Pick scan(@PathVariable String code, @RequestBody Scan scan) {
        return picking.claim(code, scan.units(), scan.version());
    }
}
