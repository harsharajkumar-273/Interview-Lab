package lab.domain;

public record Receipt(String requestId, long lineId, int units, int cents) {}
