package lab.service;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import lab.domain.Meeting;
import lab.persistence.CalendarRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@Service
public class BookingService {
    private final CalendarRepository calendar;

    public BookingService(CalendarRepository calendar) { this.calendar = calendar; }

    @Transactional
    public Meeting reserve(String room, String start, int minutes) {
        LocalTime time;
        try {
            time = LocalTime.parse(start == null ? "" : start);
        } catch (DateTimeParseException e) {
            throw new ResponseStatusException(BAD_REQUEST, "invalid time");
        }
        int from = time.getHour() * 60 + time.getMinute();
        int until = from + minutes;
        if ((minutes != 15 && minutes != 30 && minutes != 60) || time.getMinute() % 15 != 0
                || start.length() != 5 || from < 480 || until > 1080)
            throw new ResponseStatusException(BAD_REQUEST, "outside calendar rules");

        if (!calendar.lockRoom(room)) throw new ResponseStatusException(NOT_FOUND, "unknown room");
        Meeting meeting = new Meeting(room, from, until);
        if (minutes == 60 && calendar.overlaps(meeting))
            throw new ResponseStatusException(CONFLICT, "room busy");
        calendar.insert(meeting);
        return meeting;
    }
}
