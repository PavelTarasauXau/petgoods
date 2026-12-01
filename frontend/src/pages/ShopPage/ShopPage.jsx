import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Hero from "../../components/Hero/Hero";
import FiltersSidebar from "../../components/FiltersSidebar/FiltersSidebar";
import CatalogToolbar from "../../components/CatalogToolbar/CatalogToolbar";
import ProductsGrid from "../../components/ProductsGrid/ProductsGrid";
import RequestStatus from "../../components/RequestStatus/RequestStatus";
import { PRODUCTS_PATH, toProduct } from "../../api/catalog";
import { useApiGet } from "../../hooks/useApiGet";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import "./ShopPage.css";

const PAGE_SIZE = 6;
const MAX_PRICE = 99_999_999.99;

function parsePrice(text) {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) ? Math.max(0, Math.min(value, MAX_PRICE)) : null;
}

function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const isCompact = useMediaQuery("(max-width: 1024px)");

  const searchQuery = (searchParams.get("q") ?? "").trim().slice(0, 255);
  const category = (searchParams.get("category") ?? "").trim().slice(0, 100);
  const selectedRatings = (searchParams.get("ratings") ?? "")
    .split(",")
    .map(Number)
    .filter((rating) => [5, 4, 3].includes(rating));
  const priceMinText = searchParams.get("min_price") ?? "";
  const priceMaxText = searchParams.get("max_price") ?? "";
  const requestedSort = searchParams.get("sort") ?? "";
  const sortBy = /^(name|price)-(asc|desc)$/.test(requestedSort)
    ? requestedSort
    : "name-asc";
  const requestedPage = Number(searchParams.get("page"));
  const page =
    Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 2_147_483_647
      ? requestedPage
      : 1;

  const [sortField, order] = sortBy.split("-");
  const query = new URLSearchParams({
    page,
    limit: PAGE_SIZE,
    sort_by: sortField === "name" ? "title" : sortField,
    order,
  });
  if (searchQuery) query.set("search", searchQuery);
  if (category) query.set("category", category);
  if (selectedRatings.length) query.set("min_rating", Math.min(...selectedRatings));
  let minPrice = parsePrice(priceMinText);
  let maxPrice = parsePrice(priceMaxText);
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  if (minPrice !== null) query.set("min_price", minPrice.toFixed(2));
  if (maxPrice !== null) query.set("max_price", maxPrice.toFixed(2));

  const { data, error, retry } = useApiGet(`${PRODUCTS_PATH}?${query}`);
  const totalPages = data?.meta.total_pages ?? 0;
  const pageOutOfRange = page > Math.max(1, totalPages);

  function updateFilter(name, value, replace = false) {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    if (value) next.set(name, value);
    else next.delete(name);
    setSearchParams(next, { replace });
  }

  function handleRatingChange(rating, isChecked) {
    const next = isChecked
      ? [...selectedRatings, rating]
      : selectedRatings.filter((value) => value !== rating);
    updateFilter("ratings", next.join(","));
  }

  function goToPage(number) {
    const next = new URLSearchParams(searchParams);
    if (number === 1) next.delete("page");
    else next.set("page", number);
    setSearchParams(next);
  }

  // На широком экране панель стоит слева от каталога, на узком — под тулбаром.
  // Рендерим её в одном месте, чтобы не было двух копий с разным состоянием.
  const filtersSidebar = (
    <FiltersSidebar
      selectedRatings={selectedRatings}
      onRatingChange={handleRatingChange}
      priceMinText={priceMinText}
      priceMaxText={priceMaxText}
      onPriceMinChange={(value) => updateFilter("min_price", value, true)}
      onPriceMaxChange={(value) => updateFilter("max_price", value, true)}
      isOpen={filtersOpen}
      onClose={() => setFiltersOpen(false)}
    />
  );

  const activeFilters = [
    searchQuery && {
      param: "q",
      label: `Search: “${searchQuery}”`,
    },
    category && {
      param: "category",
      label: `Category: ${category}`,
    },
  ].filter(Boolean);

  return (
    <>
      <Hero />
      <section className="shop">
        <div className="container shop__container">
          {!isCompact && filtersSidebar}

          <div className="shop__content">
            <CatalogToolbar
              productsCount={data?.meta.total_items}
              sortBy={sortBy}
              onSortChange={(value) => updateFilter("sort", value)}
              onFiltersToggle={() => setFiltersOpen((prev) => !prev)}
              filtersOpen={filtersOpen}
            />

            {activeFilters.length > 0 && (
              <ul className="shop__active-filters">
                {activeFilters.map((filter) => (
                  <li key={filter.param} className="shop__active-filter">
                    <span>{filter.label}</span>
                    <button
                      type="button"
                      className="shop__active-filter-remove"
                      onClick={() => updateFilter(filter.param, "")}
                      aria-label={`Remove filter ${filter.label}`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {isCompact && filtersSidebar}
            {error && <RequestStatus message="Could not load products." onRetry={retry} />}
            {!error && !data && <RequestStatus message="Loading products…" />}
            {data && (
              <>
                {pageOutOfRange ? (
                  <p role="status">There are no products on this page.</p>
                ) : (
                  <ProductsGrid products={data.items.map(toProduct)} />
                )}
                {(totalPages > 1 || pageOutOfRange) && (
                  <nav className="shop__pagination" aria-label="Catalog pages">
                    {pageOutOfRange ? (
                      <button type="button" onClick={() => goToPage(1)}>
                        Back to page 1
                      </button>
                    ) : (
                      <>
                        <button type="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>
                          Previous
                        </button>
                        <span>Page {page} of {totalPages}</span>
                        <button type="button" disabled={page === totalPages} onClick={() => goToPage(page + 1)}>
                          Next
                        </button>
                      </>
                    )}
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

export default ShopPage;
