import "./FiltersSidebar.css";

function FiltersSidebar({
  selectedRatings,
  onRatingChange,
  priceMinText,
  priceMaxText,
  onPriceMinChange,
  onPriceMaxChange,
  isOpen,
  onClose,
}) {
  return (
    <aside className={`filters${isOpen ? " filters--open" : ""}`}>
      <div className="filters__header">
        <h2 className="filters__title">Filters</h2>
        <button
          type="button"
          className="filters__close"
          onClick={onClose}
          aria-label="Close filters"
        >
          ✕
        </button>
      </div>

      <div className="filters__group">
        <h3 className="filters__subtitle">Rating</h3>
        {[5, 4, 3].map((rating) => (
          <label key={rating} className="filters__checkbox">
            <input
              type="checkbox"
              checked={selectedRatings.includes(rating)}
              onChange={(e) => onRatingChange(rating, e.target.checked)}
            />
            <span>{rating}+ Stars</span>
          </label>
        ))}
      </div>

      <div className="filters__group">
        <h3 className="filters__subtitle">Price Range</h3>
        <div className="filters__price-labels">
          <span>Min</span>
          <span>Max</span>
        </div>
        <div className="filters__price-row">
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            className="filters__price-input"
            placeholder="0"
            aria-label="Minimum price"
            value={priceMinText}
            onChange={(e) => onPriceMinChange(e.target.value)}
          />
          <span className="filters__dash">-</span>
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            className="filters__price-input"
            placeholder="Any"
            aria-label="Maximum price"
            value={priceMaxText}
            onChange={(e) => onPriceMaxChange(e.target.value)}
          />
        </div>
      </div>
    </aside>
  );
}

export default FiltersSidebar;
