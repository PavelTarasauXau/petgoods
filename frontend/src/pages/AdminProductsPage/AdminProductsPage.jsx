import { useEffect, useRef, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { deleteProduct, PRODUCTS_PATH } from "../../api/catalog";
import RequestStatus from "../../components/RequestStatus/RequestStatus";
import { useAuth } from "../../context/useAuth";
import { useToast } from "../../context/useToast";
import { useApiGet } from "../../hooks/useApiGet";
import { formatPrice } from "../../utils/format";
import "./AdminProductsPage.css";

const PAGE_SIZE = 12;

export function RequireAdmin() {
  const { token, user, sessionError, retrySession } = useAuth();
  const { pathname, search } = useLocation();

  if (!token) {
    return <Navigate to="/login" state={{ returnTo: `${pathname}${search}` }} replace />;
  }
  if (!user) {
    return (
      <div className="page container">
        <RequestStatus
          message={sessionError ? "Could not verify your session." : "Checking your session…"}
          onRetry={sessionError ? retrySession : undefined}
        />
      </div>
    );
  }
  if (user.role !== "admin") {
    return (
      <div className="page container">
        <h1 className="page__title">Product management</h1>
        <p className="page__lead">An administrator account is required.</p>
        <Link className="admin-back" to="/account">Back to account</Link>
      </div>
    );
  }
  return <Outlet />;
}

function DeleteProductDialog({ product, onCancel, onDeleted }) {
  const { token, invalidateSession } = useAuth();
  const dialogRef = useRef(null);
  const requestRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      requestRef.current?.abort();
      dialog.close();
    };
  }, []);

  async function handleDelete(event) {
    event.preventDefault();
    if (requestRef.current) return;

    const controller = new AbortController();
    const { signal } = controller;
    requestRef.current = controller;
    setBusy(true);
    setError("");
    try {
      await deleteProduct(token, product.id, signal);
    } catch (failure) {
      if (signal.aborted) return;
      if (failure.status === 401) invalidateSession(token);
      if (failure.status !== 404) {
        setError(failure.status === 403
          ? "An administrator account is required."
          : "Could not delete the product. Try again.");
        return;
      }
    } finally {
      requestRef.current = null;
      if (!signal.aborted) setBusy(false);
    }

    if (!signal.aborted) onDeleted();
  }

  return (
    <dialog
      ref={dialogRef}
      className="admin-dialog"
      aria-labelledby="delete-product-title"
      aria-describedby="delete-product-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="delete-product-title">Delete product?</h2>
      <p id="delete-product-description">
        <strong>{product.title}</strong> will be removed from the shop catalog.
      </p>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <form className="admin-actions" onSubmit={handleDelete} aria-busy={busy}>
        <button className="admin-button" type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button className="admin-button admin-button--danger" type="submit" disabled={busy}>
          {busy ? "Deleting…" : "Delete product"}
        </button>
      </form>
    </dialog>
  );
}

export default function AdminProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedProduct, setSelectedProduct] = useState(null);
  const { showToast } = useToast();
  const search = (searchParams.get("q") ?? "").trim().slice(0, 255);
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2_147_483_647
    ? requestedPage
    : 1;
  const query = new URLSearchParams({ page, limit: PAGE_SIZE });
  if (search) query.set("search", search);

  const { data, error, retry } = useApiGet(`${PRODUCTS_PATH}?${query}`);
  const totalPages = data?.meta.total_pages ?? 0;
  const listState = { listSearch: searchParams.toString() };

  function goToPage(number) {
    const next = new URLSearchParams(searchParams);
    if (number === 1) next.delete("page");
    else next.set("page", number);
    setSearchParams(next);
  }

  function handleSearch(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("search").trim();
    setSearchParams(value ? { q: value } : {});
  }

  function handleDeleted() {
    setSelectedProduct(null);
    showToast("Product deleted.");
    if (page > 1 && data?.items.length === 1) goToPage(page - 1);
    else retry();
  }

  return (
    <div className="page admin-page">
      <div className="container">
        <Link className="admin-back" to="/account">Back to account</Link>
        <header className="admin-heading">
          <h1 className="page__title">Manage products</h1>
          <Link className="admin-button admin-button--primary" to="new" state={listState}>
            Add product
          </Link>
        </header>

        <section className="admin-panel admin-catalog" aria-label="Product catalog">
          <div className="admin-catalog__toolbar">
            <form key={search} role="search" className="admin-search" onSubmit={handleSearch}>
              <input
                type="search"
                name="search"
                aria-label="Search products"
                placeholder="Search products…"
                defaultValue={search}
                maxLength={255}
              />
              <button className="admin-button" type="submit">Search</button>
              {search && (
                <button className="admin-button" type="button" onClick={() => setSearchParams({})}>
                  Clear
                </button>
              )}
            </form>
            {data && (
              <p className="admin-catalog__count" role="status">
                {data.meta.total_items} {data.meta.total_items === 1 ? "product" : "products"}
              </p>
            )}
          </div>

          {error && <RequestStatus message="Could not load products." onRetry={retry} />}
          {!data && !error && <RequestStatus message="Loading products…" />}
          {data?.items.length === 0 && (
            <p className="admin-catalog__empty">
              {page > Math.max(1, totalPages)
                ? "There are no products on this page."
                : search ? "No products match your search." : "No products in the catalog yet."}
            </p>
          )}
          {data?.items.length > 0 && (
            <ul className="admin-products" role="list">
              {data.items.map((product) => (
                <li className="admin-product" key={product.id}>
                  <div className="admin-product__identity">
                    {product.images[0] && (
                      <img className="admin-product__image" src={product.images[0]} alt="" loading="lazy" />
                    )}
                    <div>
                      <Link className="admin-product__title" to={`/product/${product.id}`}>
                        {product.title}
                      </Link>
                      {product.category && <p>{product.category}</p>}
                    </div>
                  </div>
                  <dl className="admin-product__data">
                    <div><dt>Price</dt><dd>{formatPrice(product.price)}</dd></div>
                    <div>
                      <dt>Stock</dt>
                      <dd className={product.stock_quantity === 0 ? "admin-product__out" : undefined}>
                        {product.stock_quantity === 0 ? "Out of stock" : product.stock_quantity}
                      </dd>
                    </div>
                  </dl>
                  <div className="admin-product__actions">
                    <Link
                      className="admin-button"
                      to={`${product.id}/edit`}
                      state={listState}
                      aria-label={`Edit ${product.title}`}
                    >
                      Edit
                    </Link>
                    <button
                      className="admin-button admin-button--delete"
                      type="button"
                      aria-label={`Delete ${product.title}`}
                      onClick={() => setSelectedProduct(product)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {data && (totalPages > 1 || page > Math.max(1, totalPages)) && (
            <nav className="admin-pagination" aria-label="Product pages">
              {page > Math.max(1, totalPages) ? (
                <button className="admin-button" type="button" onClick={() => goToPage(Math.max(1, totalPages))}>
                  Back to products
                </button>
              ) : (
                <>
                  <button className="admin-button" type="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>
                    Previous
                  </button>
                  <span>Page {page} of {totalPages}</span>
                  <button className="admin-button" type="button" disabled={page === totalPages} onClick={() => goToPage(page + 1)}>
                    Next
                  </button>
                </>
              )}
            </nav>
          )}
        </section>
      </div>

      {selectedProduct && (
        <DeleteProductDialog
          product={selectedProduct}
          onCancel={() => setSelectedProduct(null)}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}
