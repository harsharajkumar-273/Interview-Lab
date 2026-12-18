package lab.domain;

public record Bin(String id, String sku, String label, int onHand, int reorderPoint, int version) {}
