package lab.domain;

public record SaleLine(int id, String state, int gross, int refunded) {
    public int net() { return gross - refunded; }
    public boolean payable() { return state.equals("CAPTURED"); }
}
