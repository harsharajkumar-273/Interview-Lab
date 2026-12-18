package lab.domain;

import java.util.List;

public record Statement(String merchant, List<SaleLine> lines, int availableCents, int transferredCents) {}
