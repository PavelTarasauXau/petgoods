import "./CartToast.css";

function CartToast({ isVisible, message, onClose, kind }) {
  const failed = kind === "error";
  return (
    <div
      className={isVisible ? "cart-toast cart-toast--visible" : "cart-toast"}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className={`cart-toast__icon${failed ? " cart-toast__icon--error" : ""}`} aria-hidden="true">
        {failed ? "!" : "✓"}
      </div>

      <p className="cart-toast__text">{message}</p>

      <button
        type="button"
        className="cart-toast__close"
        onClick={onClose}
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  );
}

export default CartToast;
