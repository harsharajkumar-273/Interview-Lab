package lab.domain;

import java.util.List;

public record Roster(String code, String title, int capacity, int occupied, int waiting,
                     int changes, List<Booking> bookings) {}
