package lab.domain;

public record Parcel(String code, String depot, String destination, int version, int minute, String status) {
    public boolean canAdvanceTo(String next) {
        return switch(status) {
            case "IN_TRANSIT" -> "OUT_FOR_DELIVERY".equals(next);
            case "OUT_FOR_DELIVERY" -> "DELIVERED".equals(next);
            default -> false;
        };
    }
}
