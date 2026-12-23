import App from "./App";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";

export default function RootApplication() {
  if (window.location.pathname === "/login") return <LoginPage />;
  if (window.location.pathname === "/register") return <RegisterPage />;
  return <App />;
}
