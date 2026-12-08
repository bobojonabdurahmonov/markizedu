import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import "./Admin.css";

export default function Admin() {
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
  
    setError("");
  
    // Parolni tekshirish
    if (password !== "12345") {
      setError("Login yoki parol noto‘g‘ri.");
      return;
    }
  
    setLoading(true);
  
    try {
      const response = await api.post("/auth/login/", {
        username: username.trim(),
        password,
      });
  
      const { access, refresh } = response.data;
  
      localStorage.setItem("access", access);
      localStorage.setItem("refresh", refresh);
  
      localStorage.setItem(
        "user",
        JSON.stringify({
          username: username.trim(),
        })
      );
  
      sessionStorage.setItem("adminLoggedIn", "true");
  
      navigate("/admin/panel", { replace: true });
    } catch (err) {
      console.error("Admin login error:", err);
  
      if (err.response?.status === 401) {
        setError("Login yoki parol noto‘g‘ri.");
      } else {
        setError("Server bilan bog‘lanishda xatolik yuz berdi.");
      }
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="admin-login-page">
      <form className="admin-login-card" onSubmit={handleLogin}>
        <div className="admin-login-icon">🔐</div>

        <h1>Admin Panel</h1>

        <p>englishCentercds boshqaruv tizimi</p>

        <label htmlFor="admin-username">Login</label>

        <input
          id="admin-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Admin login"
          autoComplete="username"
          required
        />

        <label htmlFor="admin-password">Parol</label>

        <input
          id="admin-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Admin paroli"
          autoComplete="current-password"
          required
        />

        {error && <p className="admin-error">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? "Kirilmoqda..." : "Kirish →"}
        </button>
      </form>
    </main>
  );
}
