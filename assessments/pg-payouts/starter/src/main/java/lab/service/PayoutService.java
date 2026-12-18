package lab.service;

import lab.domain.*;
import lab.persistence.Ledger;
import java.math.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class PayoutService {
    private final Ledger ledger;
    private static final BigDecimal RATE = new BigDecimal("0.025");

    public PayoutService(Ledger ledger) { this.ledger = ledger; }

    private int afterFee(SaleLine sale) {
        int fee = BigDecimal.valueOf(sale.net()).multiply(RATE)
            .setScale(0, RoundingMode.DOWN).intValueExact();
        return sale.net() - fee;
    }

    @Transactional(readOnly = true)
    public Statement summary(String merchant) {
        if (!ledger.exists(merchant, false)) throw new ResponseStatusException(NOT_FOUND,"unknown seller");
        var lines = ledger.lines(merchant);
        int total = lines.stream().filter(SaleLine::payable).mapToInt(this::afterFee).sum();
        return new Statement(merchant, lines, total, ledger.transferred(merchant));
    }

    @Transactional
    public Statement release(String merchant, String reference) {
        if (reference == null || reference.isBlank()) throw new ResponseStatusException(BAD_REQUEST,"reference required");
        if (!ledger.exists(merchant,true)) throw new ResponseStatusException(NOT_FOUND,"unknown seller");
        String owner = ledger.owner(reference);
        if (merchant.equals(owner)) return summary(merchant);
        if (owner != null) throw new ResponseStatusException(CONFLICT,"reference in use");
        int total = summary(merchant).availableCents();
        if (total < 1) throw new ResponseStatusException(CONFLICT,"no balance");
        ledger.release(merchant,total,reference);
        return summary(merchant);
    }
}
