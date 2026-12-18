package lab.web;

import java.util.List;
import lab.domain.Parcel;
import lab.service.ScanService;
import lab.persistence.ScanLedger;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/parcels")
public class DispatchController {
    private final ScanLedger ledger;
    private final ScanService service;
    public DispatchController(ScanLedger ledger, ScanService service) {
        this.ledger = ledger;
        this.service = service;
    }
    public record Scan(String status, int minute, int version) {}

    @GetMapping
    public List<Parcel> board() { return ledger.board(); }

    @GetMapping("/{code}")
    public Parcel read(@PathVariable String code) { return service.lookup(code); }

    @PostMapping("/{code}")
    public Parcel scan(@PathVariable String code, @RequestBody Scan body) {
        return service.advance(code, body.status(), body.minute(), body.version());
    }
}
