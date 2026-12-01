import { Outlet, useMatch } from "react-router-dom";
import Header from "../Header/Header";
import Footer from "../Footer/Footer";

function MainLayout() {
  const isLoginPage = useMatch("/login");

  return (
    <>
      <Header />
      <main>
        <Outlet />
      </main>
      {!isLoginPage && <Footer />}
    </>
  );
}

export default MainLayout;
