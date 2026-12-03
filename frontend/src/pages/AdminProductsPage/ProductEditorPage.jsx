import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { PRODUCTS_PATH, saveProduct } from "../../api/catalog";
import RequestStatus from "../../components/RequestStatus/RequestStatus";
import { useAuth } from "../../context/useAuth";
import { useToast } from "../../context/useToast";
import { useApiGet } from "../../hooks/useApiGet";
import { buildProductPayload, getInitialProductDetails } from "./productFormData";
import "./AdminProductsPage.css";

function getSaveError(failure) {
  if (failure.status === 403) return "An administrator account is required.";
  if (failure.status === 404) return "This product is no longer in the catalog.";
  if (failure.status === 422) return "Check the product details and image URLs, then try again.";
  return "Could not save the product. Try again.";
}

function ProductForm({ product, listPath }) {
  const { token, invalidateSession } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(null);
  const [initialDetails] = useState(() => getInitialProductDetails(product));
  const [images, setImages] = useState(() => {
    const urls = product?.images ?? [];
    return Array.from({ length: Math.max(3, urls.length) }, (_, id) => ({ id, url: urls[id] ?? "" }));
  });
  const [specificationRows, setSpecificationRows] = useState(() =>
    initialDetails.specifications.map((specification, id) => ({ id, specification })),
  );
  const nextImageId = useRef(images.length);
  const nextSpecificationId = useRef(specificationRows.length);

  useEffect(() => () => requestRef.current?.abort(), []);

  function addImage() {
    const id = nextImageId.current++;
    setImages((current) => [...current, { id, url: "" }]);
  }

  function addSpecification() {
    const id = nextSpecificationId.current++;
    setSpecificationRows((current) => [...current, { id }]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (requestRef.current) return;
    const fields = new FormData(event.currentTarget);
    let payload;
    try {
      payload = buildProductPayload(fields, product, initialDetails, specificationRows);
    } catch (failure) {
      setError(failure.message);
      return;
    }
    if (!Object.keys(payload).length) {
      navigate(listPath, { replace: true });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    requestRef.current = controller;
    setError("");
    setBusy(true);
    try {
      await saveProduct(token, product?.id, payload, signal);
      if (!signal.aborted) {
        showToast(product ? "Product updated." : "Product added.");
        navigate(product ? listPath : "/admin/products", { replace: true });
      }
    } catch (failure) {
      if (!signal.aborted) {
        if (failure.status === 401) invalidateSession(token);
        setError(getSaveError(failure));
      }
    } finally {
      requestRef.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <form className="admin-editor" onSubmit={handleSubmit} aria-busy={busy}>
      <fieldset className="admin-editor__fields" disabled={busy}>
        <div className="admin-editor__columns">
          <section className="admin-panel admin-editor__panel" aria-labelledby="product-details-title">
            <h2 id="product-details-title">Product details</h2>
            <label className="admin-field">
              Product name
              <input name="title" defaultValue={product?.title} maxLength={255} required />
            </label>
            <label className="admin-field">
              Description
              <textarea name="description" defaultValue={product?.description} rows={5} required />
            </label>
            <label className="admin-field">
              Category
              <input name="category" defaultValue={product?.category ?? ""} maxLength={100} />
            </label>
            <div className="admin-editor__numbers">
              <label className="admin-field">
                Price ($)
                <input
                  name="price" type="number" inputMode="decimal" min="0" max="99999999.99" step="0.01"
                  defaultValue={product?.price} required
                />
              </label>
              <label className="admin-field">
                Stock quantity
                <input
                  name="stock_quantity" type="number" min="0" max="2147483647" step="1"
                  defaultValue={product?.stock_quantity ?? 0} required
                />
              </label>
              <label className="admin-field">
                Rating (0–5)
                <input
                  name="rating" type="number" inputMode="decimal" min="0" max="5" step="any"
                  defaultValue={product?.rating ?? 0} required
                />
              </label>
            </div>
          </section>

          <section className="admin-panel admin-editor__panel" aria-labelledby="product-images-title">
            <h2 id="product-images-title">Product images</h2>
            <p className="admin-hint">Add at least three image URLs. The first image is shown in the shop catalog.</p>
            {images.map(({ id, url }, index) => (
              <div className="admin-image-field" key={id}>
                <label className="admin-field">
                  {index === 0 ? "Main image URL" : `Image ${index + 1} URL`}
                  <input
                    name="image" type="url" defaultValue={url} placeholder="https://"
                    maxLength={2083} required={!product && index < 3}
                  />
                </label>
                {images.length > 3 && (
                  <button
                    className="admin-button admin-button--delete"
                    type="button"
                    aria-label={`Remove image ${index + 1}`}
                    onClick={() => setImages((current) => current.filter((image) => image.id !== id))}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            <button className="admin-button" type="button" onClick={addImage}>Add image URL</button>
          </section>
        </div>

        <details className="admin-panel admin-details">
          <summary>Highlights and specifications</summary>
          <div className="admin-details__fields">
            <label className="admin-field">
              Highlights
              <textarea name="highlights" rows={3} defaultValue={initialDetails.highlights} />
              <span className="admin-hint">Enter one highlight per line.</span>
            </label>
            {specificationRows.map(({ id, specification }, index) => (
              <div className="admin-specification" key={id}>
                <label className="admin-field">
                  Specification name
                  <input name="specification-label" defaultValue={specification?.label} />
                </label>
                <label className="admin-field">
                  Value
                  <input name="specification-value" defaultValue={specification?.value} />
                </label>
                <button
                  className="admin-button admin-button--delete"
                  type="button"
                  aria-label={`Remove specification ${index + 1}`}
                  onClick={() => setSpecificationRows((current) => current.filter((row) => row.id !== id))}
                >
                  Remove
                </button>
              </div>
            ))}
            <button className="admin-button" type="button" onClick={addSpecification}>Add specification</button>
          </div>
        </details>
      </fieldset>

      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="admin-actions">
        <Link className="admin-button" to={listPath}>Cancel</Link>
        <button className="admin-button admin-button--primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : product ? "Save changes" : "Create product"}
        </button>
      </div>
    </form>
  );
}

export default function ProductEditorPage() {
  const { productId } = useParams();
  const { state } = useLocation();
  const editing = productId !== undefined;
  const validId = /^\d+$/.test(productId ?? "") && Number(productId) > 0 && Number(productId) <= 2_147_483_647;
  const listSearch = typeof state?.listSearch === "string" && state.listSearch;
  const listPath = listSearch ? `/admin/products?${listSearch}` : "/admin/products";
  const { data, error, retry } = useApiGet(validId ? `${PRODUCTS_PATH}/${productId}` : null);
  const missing = editing && (!validId || error?.status === 404);

  return (
    <div className="page admin-page">
      <div className="container">
        <Link className="admin-back" to={listPath}>Back to products</Link>
        <header className="admin-heading">
          <h1 className="page__title">{editing ? "Edit product" : "Add product"}</h1>
        </header>

        {missing && <RequestStatus message="This product is no longer in the catalog." />}
        {!missing && error && <RequestStatus message="Could not load the product." onRetry={retry} />}
        {validId && !data && !error && <RequestStatus message="Loading product…" />}
        {(!editing || data) && <ProductForm key={data?.id ?? "new"} product={data} listPath={listPath} />}
      </div>
    </div>
  );
}
