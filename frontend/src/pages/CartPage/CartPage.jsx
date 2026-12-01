import { useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../../context/useCart";
import RequestStatus from "../../components/RequestStatus/RequestStatus";
import { formatPrice, pluralizeItems } from "../../utils/format";
import "./CartPage.css";
import labelIcon from "../../assets/label.png";
import clockIcon from "../../assets/clock.png";
import locationIcon from "../../assets/location.png";
import binIcon from "../../assets/bin.png";
import bagIcon from "../../assets/bag.png";

const FREE_SHIPPING_MIN = 50;

function CartPage() {
  const {
    items,
    mode,
    cartLoading,
    cartLoadFailed,
    cartBusy,
    retryCartLoad,
    changeQuantity,
    totalItemCount,
    subtotal,
    promo,
    promoNotice,
    applyPromo,
  } = useCart();
  const [promoInput, setPromoInput] = useState("");
  const [promoError, setPromoError] = useState(null);
  const [cartError, setCartError] = useState(null);
  const isCustomer = mode === "customer";
  const qualifiesFreeShipping = Number(subtotal) >= FREE_SHIPPING_MIN;

  async function updateQuantity(itemId, quantity) {
    setCartError(null);
    const result = await changeQuantity(itemId, quantity);
    if (result && !result.ok) setCartError(result.message);
  }

  async function handlePromoApply(event) {
    event.preventDefault();
    const code = promoInput.trim();
    if (!code) return;
    setPromoError(null);
    const result = await applyPromo(code);
    if (result?.ok) setPromoInput("");
    else if (result) setPromoError(result.message);
  }

  if (mode === "admin") {
    return (
      <div className="cart-page cart-page--empty">
        <div className="container cart-page__empty-inner">
          <h1 className="cart-page__empty-title">Cart for customers</h1>
          <p className="cart-page__empty-text">Use a customer account to shop with a cart.</p>
          <Link to="/account" className="cart-page__empty-cta">Account</Link>
        </div>
      </div>
    );
  }

  if (cartLoading || cartLoadFailed) {
    return (
      <div className="cart-page">
        <div className="container">
          <RequestStatus
            message={cartLoading ? "Loading your cart…" : "Could not load your cart."}
            onRetry={cartLoadFailed ? retryCartLoad : undefined}
          />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="cart-page cart-page--empty">
        <div className="container cart-page__empty-inner">
          <div className="cart-page__empty-icon" aria-hidden="true">
            <img src={bagIcon} alt="" />
          </div>
          <h1 className="cart-page__empty-title">Your cart is empty</h1>
          <p className="cart-page__empty-text">
            Discover amazing products for your furry friends!
          </p>
          <Link to="/" className="cart-page__empty-cta">
            Start Shopping
            <span className="cart-page__empty-cta-arrow" aria-hidden="true">
              ›
            </span>
          </Link>
          {mode === "guest" && (
            <Link className="cart-page__login-link" to="/login" state={{ returnTo: "/cart" }}>
              Log in to view your account cart
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="cart-page" aria-busy={Boolean(cartBusy)}>
      <div className="cart-page__topbar">
        <div className="container cart-page__container">
          <header className="cart-page__header">
            <div>
              <h1 className="cart-page__title">{isCustomer ? "Shopping Bag" : "Guest Bag"}</h1>
              <p className="cart-page__subtitle">
                {pluralizeItems(totalItemCount)} ready for checkout
              </p>
            </div>

            <ol className="cart-page__steps" aria-label="Checkout progress">
              <li className="cart-page__step cart-page__step--active">
                <span className="cart-page__step-number">1</span>
                <span>Cart</span>
              </li>
              <li className="cart-page__step">
                <span className="cart-page__step-number">2</span>
                <span>Checkout</span>
              </li>
              <li className="cart-page__step">
                <span className="cart-page__step-number">3</span>
                <span>Complete</span>
              </li>
            </ol>
          </header>

          <div
            className={`cart-page__shipping-banner ${
              qualifiesFreeShipping ? "cart-page__shipping-banner--ok" : ""
            }`}
          >
            <span className="cart-page__shipping-left">
              <img
                src={labelIcon}
                alt=""
                className="cart-page__shipping-icon"
              />
              <span>
                Free shipping on orders over{" "}
                <strong>${FREE_SHIPPING_MIN}</strong>
              </span>
            </span>

            {qualifiesFreeShipping ? (
              <span className="cart-page__shipping-qualified">
                Qualified! <span aria-hidden="true">✓</span>
              </span>
            ) : (
              <span className="cart-page__shipping-hint">
                Add {formatPrice(FREE_SHIPPING_MIN - Number(subtotal))} more
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="container cart-page__container cart-page__content">
        {cartError && <p className="cart-page__request-error" role="alert">{cartError}</p>}
        <div className="cart-page__grid">
          <ul className="cart-page__items">
            {items.map(({ id, product, quantity, available, line_total }) => (
              <li key={id} className="cart-line">
                <Link
                  to={`/product/${product.id}`}
                  className="cart-line__image-link"
                >
                  <img
                    src={product.images[0]}
                    alt=""
                    className="cart-line__thumb"
                  />
                </Link>

                <div className="cart-line__main">
                  <Link
                    to={`/product/${product.id}`}
                    className="cart-line__title-link"
                  >
                    <h2 className="cart-line__title">{product.title}</h2>
                  </Link>

                  <p className="cart-line__category">{product.category}</p>
                  {!available && <p className="cart-line__unavailable">Unavailable</p>}

                  <div className="cart-line__row">
                    <div className="cart-line__qty">
                      <button
                        type="button"
                        className="cart-line__qty-btn"
                        onClick={() => updateQuantity(
                          id,
                          !available && product.stock_quantity > 0
                            ? Math.min(quantity - 1, product.stock_quantity)
                            : quantity - 1,
                        )}
                        disabled={cartBusy}
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>

                      <span className="cart-line__qty-value">{quantity}</span>

                      <button
                        type="button"
                        className="cart-line__qty-btn"
                        onClick={() => updateQuantity(id, quantity + 1)}
                        disabled={cartBusy || !available || (isCustomer && quantity >= product.stock_quantity)}
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>

                    <div className="cart-line__prices">
                      <span className="cart-line__line-total">
                        {formatPrice(line_total)}
                      </span>
                      <span className="cart-line__each">
                        {formatPrice(product.price)} each
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="cart-line__remove"
                  onClick={() => updateQuantity(id, 0)}
                  disabled={cartBusy}
                  aria-label={`Remove ${product.title}`}
                >
                  <img src={binIcon} alt="" />
                </button>
              </li>
            ))}
          </ul>

          <aside className="cart-summary">
            <div className="cart-summary__head">
              <h2 className="cart-summary__head-title">Order Summary</h2>
              <p className="cart-summary__head-sub">
                {pluralizeItems(totalItemCount)} in your bag
              </p>
            </div>

            {isCustomer ? (
              <>
                <label className="cart-summary__promo-label" htmlFor="cart-promo">
                  <span className="cart-summary__promo-label-icon">
                    <img src={labelIcon} alt="" />
                  </span>
                  <span>Promo Code</span>
                </label>
                <form className="cart-summary__promo" onSubmit={handlePromoApply}>
                  <input
                    id="cart-promo"
                    type="text"
                    className="cart-summary__promo-input"
                    placeholder="Enter code"
                    maxLength={50}
                    value={promoInput}
                    disabled={cartBusy}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      setPromoError(null);
                    }}
                    aria-invalid={Boolean(promoError)}
                    aria-describedby={promoError ? "promo-error" : undefined}
                  />
                  <button type="submit" className="cart-summary__promo-btn" disabled={cartBusy}>
                    Apply
                  </button>
                </form>
              </>
            ) : (
              <p className="cart-page__guest-note">
                  This bag is saved on this device. <Link to="/login" state={{ returnTo: "/cart" }}>
                  Log in to use your account cart and apply a promo code.
                </Link>
              </p>
            )}

            {(promoError || promoNotice) && (
              <p id="promo-error" className="cart-summary__promo-error" role="alert">
                {promoError || promoNotice}
              </p>
            )}

            {promo && (
              <p className="cart-summary__promo-ok">
                Promo {promo.code} applied ({promo.discount_percentage}% off)
              </p>
            )}

            <dl className="cart-summary__rows">
              <div className="cart-summary__row">
                <dt>Subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>

              {promo && (
                <div className="cart-summary__row cart-summary__row--muted">
                  <dt>Discount ({promo.discount_percentage}%)</dt>
                  <dd>−{formatPrice(promo.discount)}</dd>
                </div>
              )}

              <div className="cart-summary__row cart-summary__row--total">
                <dt>Total</dt>
                <dd>{formatPrice(promo?.total ?? subtotal)}</dd>
              </div>
            </dl>

            <div className="cart-summary__meta">
              <div className="cart-summary__meta-card">
                <span className="cart-summary__meta-icon cart-summary__meta-icon--blue">
                  <img src={clockIcon} alt="" />
                </span>
                <div>
                  <p className="cart-summary__meta-title">Delivery Time</p>
                  <p className="cart-summary__meta-value">3–5 business days</p>
                </div>
              </div>

              <div className="cart-summary__meta-card">
                <span className="cart-summary__meta-icon cart-summary__meta-icon--purple">
                  <img src={locationIcon} alt="" />
                </span>
                <div>
                  <p className="cart-summary__meta-title">Shipping To</p>
                  <p className="cart-summary__meta-value">
                    123 Main Street, NY 10001
                  </p>
                </div>
              </div>
            </div>

            <button type="button" className="cart-summary__checkout">
              Proceed to Checkout
            </button>

            <Link to="/" className="cart-summary__continue">
              ← Continue Shopping
            </Link>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default CartPage;
