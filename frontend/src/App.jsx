import { Routes, Route } from "react-router-dom";
import MainLayout from "./components/Layout/MainLayout";
import ScrollToTop from "./components/ScrollToTop/ScrollToTop";
import ShopPage from "./pages/ShopPage/ShopPage.jsx";
import CategoriesPage from "./pages/CategoriesPage/CategoriesPage.jsx";
import DealsPage from "./pages/DealsPage/DealsPage.jsx";
import AboutPage from "./pages/AboutPage/AboutPage.jsx";
import ProductPage from "./pages/ProductPage/ProductPage.jsx";
import CartPage from "./pages/CartPage/CartPage.jsx";
import AuthPage, { AccountPage } from "./pages/AuthPage/AuthPage.jsx";
import AdminProductsPage, { RequireAdmin } from "./pages/AdminProductsPage/AdminProductsPage.jsx";
import ProductEditorPage from "./pages/AdminProductsPage/ProductEditorPage.jsx";
import NotFoundPage from "./pages/NotFoundPage/NotFoundPage.jsx";
import "./App.css";

function App() {
  return (
    <div className="app">
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<ShopPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="deals" element={<DealsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="product/:id" element={<ProductPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="login" element={<AuthPage key="login" />} />
          <Route path="register" element={<AuthPage key="register" isRegistering />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="admin/products" element={<RequireAdmin />}>
            <Route index element={<AdminProductsPage />} />
            <Route path="new" element={<ProductEditorPage />} />
            <Route path=":productId/edit" element={<ProductEditorPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </div>
  );
}

export default App;
