import { SearchService } from "./search.service";
import type { PrismaService } from "../database/prisma.service";

function setup() {
  const findMany = jest.fn().mockResolvedValue([]);
  const model = { findMany };
  const service = new SearchService({
    businessPartner: model, invoice: model, product: model, account: model,
  } as unknown as PrismaService);
  return { findMany, service };
}

test("empty company and short queries skip database calls", async () => {
  const { service, findMany } = setup();
  expect(await service.search("", "demo")).toEqual([]);
  expect(await service.search("company", " a ")).toEqual([]);
  expect(findMany).not.toHaveBeenCalled();
});

test("search limits each category and excludes protected records", async () => {
  const { service, findMany } = setup();
  await service.search("company", " demo ");
  expect(findMany).toHaveBeenCalledTimes(5);
  for (const [query] of findMany.mock.calls) {
    expect(query.take).toBe(5);
    expect(query.where).toMatchObject({ companyId: "company", deletedAt: null });
    expect(query.where.name ?? query.where.invoiceNo).toEqual({ contains: "demo", mode: "insensitive" });
    if (query.where.bpType || query.where.invoiceNo) expect(query.where.confidentialityLevel).toBe("NONE");
  }
  expect(findMany.mock.calls.filter(([query]) => query.where.confidentialityLevel === "NONE")).toHaveLength(4);
});
