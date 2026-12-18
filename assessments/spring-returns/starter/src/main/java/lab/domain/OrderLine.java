package lab.domain;

public record OrderLine(long id, String item, String customer, int quantity,
                        int unitCents, int discountCents, int returned) {
    public int remaining() { return quantity - returned; }
}
