package lab.web;

import lab.domain.*;
import lab.service.BookingService;
import lab.persistence.CalendarRepository;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/rooms")
public class CalendarController {
    private final CalendarRepository calendar;
    private final BookingService bookings;

    public CalendarController(CalendarRepository calendar, BookingService bookings) {
        this.calendar = calendar;
        this.bookings = bookings;
    }

    public record Request(String start, int minutes) {}

    @GetMapping
    public List<Room> rooms() { return calendar.rooms(); }

    @GetMapping("/{room}/bookings")
    public List<Meeting> day(@PathVariable String room) { return calendar.schedule(room); }

    @PostMapping("/{room}/bookings")
    public Meeting create(@PathVariable String room, @RequestBody Request body) {
        return bookings.reserve(room, body.start(), body.minutes());
    }
}
