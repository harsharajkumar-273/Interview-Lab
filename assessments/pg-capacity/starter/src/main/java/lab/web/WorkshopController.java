package lab.web;

import lab.domain.*;
import lab.service.BookingService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class WorkshopController {
    private final BookingService service;
    public WorkshopController(BookingService service) { this.service=service; }
    public record Cancellation(int bookingId) {}

    @GetMapping("/bookings/{id}")
    public Booking detail(@PathVariable int id) { return service.get(id); }

    @GetMapping("/workshops/{code}")
    public Roster read(@PathVariable String code) { return service.snapshot(code); }

    @PostMapping("/workshops/{code}")
    public Roster cancel(@PathVariable String code,@RequestBody Cancellation body) {
        return service.cancel(code,body.bookingId());
    }
}
