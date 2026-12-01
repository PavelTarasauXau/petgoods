import { useGuestCart } from "../hooks/useGuestCart";
import { useCustomerCart } from "../hooks/useCustomerCart";
import { CartContext } from "./useCart";
import { useAuth } from "./useAuth";
import { useToast } from "./useToast";

export function CartProvider({ children }) {
  const { token, user, sessionError, retrySession, invalidateSession } = useAuth();
  const { showToast } = useToast();
  const customer = user?.role === "customer" ? user : null;
  const guestCart = useGuestCart(!token);
  const customerCart = useCustomerCart(customer, token, invalidateSession);
  const mode = !token ? "guest" : !user ? "session" : customer ? "customer" : "admin";
  const cart = mode === "guest" ? guestCart : customerCart;
  const cartLoading = mode === "session" ? !sessionError : cart.cartLoading;
  const cartLoadFailed = mode === "session" ? sessionError : cart.cartLoadFailed;
  const retryCartLoad = mode === "session" ? retrySession : cart.retryCartLoad;
  const totalItemCount = cart.items.reduce((total, item) => total + item.quantity, 0);

  async function addItem(product, quantity = 1) {
    if (mode !== "guest" && mode !== "customer") return;
    const result = await cart.addItem(product, quantity);
    if (!result) return;
    if (result.ok) showToast(`${product.title} added to cart!`);
    else showToast(result.message, "error");
  }

  return (
    <CartContext.Provider
      value={{
        ...cart,
        mode,
        cartLoading,
        cartLoadFailed,
        retryCartLoad,
        addItem,
        totalItemCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
