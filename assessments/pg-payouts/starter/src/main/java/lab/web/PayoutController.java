package lab.web;

import lab.domain.Statement;
import lab.service.PayoutService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settlements/{merchant}")
public class PayoutController {
    private final PayoutService service;
    public PayoutController(PayoutService service) { this.service = service; }
    public record Release(String reference) {}

    @GetMapping
    public Statement preview(@PathVariable String merchant) { return service.summary(merchant); }

    @PostMapping
    public Statement pay(@PathVariable String merchant, @RequestBody Release body) {
        return service.release(merchant,body.reference());
    }
}
