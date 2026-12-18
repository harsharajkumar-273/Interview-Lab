package lab.service;

import lab.domain.Parcel;
import lab.persistence.ScanLedger;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class ScanService {
    private final ScanLedger ledger;

    public ScanService(ScanLedger ledger) { this.ledger = ledger; }

    public Parcel lookup(String code) {
        return ledger.snapshot(code).orElseThrow(() -> new ResponseStatusException(NOT_FOUND,"unknown parcel"));
    }

    @Transactional
    public Parcel advance(String code, String status, int minute, int version) {
        if (minute < 0 || minute > 1439)
            throw new ResponseStatusException(BAD_REQUEST,"invalid minute");
        ledger.lock(code);
        Parcel current = lookup(code);
        if (version > current.version())
            throw new ResponseStatusException(CONFLICT,"stale revision");
        if (minute < current.minute())
            throw new ResponseStatusException(CONFLICT,"late scan");
        if (!current.canAdvanceTo(status))
            throw new ResponseStatusException(CONFLICT,"invalid handoff");

        ledger.record(code, minute, status);
        return lookup(code);
    }
}
