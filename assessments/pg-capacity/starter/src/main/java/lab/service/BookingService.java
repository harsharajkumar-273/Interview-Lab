package lab.service;

import lab.domain.*;
import lab.persistence.RosterRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class BookingService {
    private final RosterRepository repo;

    public BookingService(RosterRepository repo) { this.repo=repo; }

    public Booking get(int id) {
        return repo.find(id).orElseThrow(()->new ResponseStatusException(NOT_FOUND,"unknown booking"));
    }

    @Transactional(readOnly=true)
    public Roster snapshot(String code) {
        return repo.snapshot(code).orElseThrow(()->new ResponseStatusException(NOT_FOUND,"unknown workshop"));
    }

    @Transactional
    public Roster cancel(String code, int id) {
        repo.lock(code);
        Booking previous=get(id);
        if (!previous.workshop().equals(code))
            throw new ResponseStatusException(CONFLICT,"wrong workshop");
        if (previous.status().equals("CANCELLED")) return snapshot(code);

        repo.change(id,"CANCELLED");
        if (!previous.status().equals("CANCELLED")) {
            repo.firstWaiting(code).ifPresent(next -> repo.change(next.id(),"CONFIRMED"));
        }
        return snapshot(code);
    }
}
