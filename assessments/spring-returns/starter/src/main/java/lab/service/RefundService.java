package lab.service;

import lab.domain.*;
import lab.persistence.ReturnsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class RefundService {
    private final ReturnsRepository returns;

    public RefundService(ReturnsRepository returns) { this.returns = returns; }

    @Transactional
    public Receipt issue(long id, String requestId, int units) {
        if (requestId == null || requestId.isBlank() || requestId.length() > 64 || units <= 0)
            throw new ResponseStatusException(BAD_REQUEST, "invalid return");

        OrderLine line = returns.lock(id)
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "line not found"));
        var saved = returns.find(requestId);
        if (saved.isPresent()) {
            Receipt previous = saved.get();
            if (previous.lineId() != id || previous.units() != units)
                throw new ResponseStatusException(CONFLICT, "request already used");
            return previous;
        }

        if (line.remaining() < units)
            throw new ResponseStatusException(CONFLICT, "too many units");
        int credit = line.unitCents() * units - line.discountCents();
        Receipt receipt = new Receipt(requestId, id, units, credit);
        returns.save(receipt);
        return receipt;
    }
}
