package lab.web;

import lab.domain.*;
import lab.service.RefundService;
import lab.persistence.ReturnsRepository;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ReturnsController {
    private final ReturnsRepository repo;
    private final RefundService refunds;

    public ReturnsController(ReturnsRepository repo, RefundService refunds) {
        this.repo = repo;
        this.refunds = refunds;
    }

    public record ReturnRequest(String requestId, int units) {}

    @GetMapping("/orders")
    public List<OrderLine> orders() { return repo.orders(); }

    @GetMapping("/returns/{id}")
    public List<Receipt> history(@PathVariable long id) { return repo.history(id); }

    @PostMapping("/returns/{id}")
    public Receipt create(@PathVariable long id, @RequestBody ReturnRequest body) {
        return refunds.issue(id, body.requestId(), body.units());
    }
}
