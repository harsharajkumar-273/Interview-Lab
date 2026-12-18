package lab.service;

import lab.domain.Pick;
import lab.persistence.StockRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class PickingService {
    private final StockRepository stock;

    public PickingService(StockRepository stock) { this.stock = stock; }

    @Transactional
    public Pick claim(String code, int units, int version) {
        if (units <= 0) throw new ResponseStatusException(BAD_REQUEST, "positive units required");
        if (!stock.decrement(code, units, version))
            throw new ResponseStatusException(CONFLICT, "refresh stock");
        Pick event = new Pick(code, units, stock.balance(code));
        stock.append(event);
        return event;
    }
}
