
import "./App.css";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";

function Snowfall() {
  const [snowflakes, setSnowflakes] = useState([]);

  useEffect(() => {
    const flakes = Array.from({ length: 65 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      size: Math.random() * 7 + 3,
      duration: Math.random() * 10 + 7,
      delay: Math.random() * -15,
      opacity: Math.random() * 0.6 + 0.3,
      drift: Math.random() * 100 - 50,
    }));

    setSnowflakes(flakes);
  }, []);

  return (
    <div className="snowfall">
      {snowflakes.map((flake) => (
        <span
          key={flake.id}
          className="snowflake"
          style={{
            left: `${flake.left}%`,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            opacity: flake.opacity,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            "--drift": `${flake.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

function App() {
  return (
    <div className="landing">
      <Snowfall />

      <header className="navbar">
        <Link to="/" className="logo">
          <span className="logo-icon">E</span>
          <span>englishCentercds</span>
        </Link>

        <div className="nav-buttons">
          <Link to="/login" className="btn btn-outline">
            Login
          </Link>
          <Link to="/register" className="btn btn-primary">
            Register
          </Link>
        </div>
      </header>

      <div className="icicles">
        {Array.from({ length: 35 }).map((_, i) => (
          <span
            key={i}
            className="icicle"
            style={{
              left: `${(i / 35) * 100}%`,
              height: `${Math.random() * 25 + 15}px`,
              width: `${Math.random() * 7 + 4}px`,
            }}
          />
        ))}
      </div>

      <main className="landing-main">
        <div className="christmas-tree">
          <div className="tree-star">⭐</div>
          <div className="tree-part tree-top">🎄</div>
          <div className="tree-decorations">
            <span>🔴</span>
            <span>🟡</span>
            <span>🔵</span>
            <span>🔴</span>
            <span>✨</span>
          </div>
          <div className="tree-gifts">
            🎁 🎁
          </div>
        </div>
        <section className="hero">
          <span className="eyebrow">
            ❄ YOUR IELTS JOURNEY STARTS HERE ❄
          </span>

          <h1>
            DISCOVER AND DEVELOP
            <br />
            YOUR IELTS IN CD TEST
          </h1>

          <p className="hero-description">
            Practice your skills. Build your confidence.
            <br />
            Prepare for success.
          </p>

          <Link to="/login" className="btn btn-primary get-started">
            Get Started <span>→</span>
          </Link>
        </section>

        <section className="features">
          <article className="feature-card">
            <div className="feature-icon">📖</div>
            <h2>Reading</h2>
            <p>
              Improve your reading skills with structured
              IELTS practice tests.
            </p>
          </article>

          <article className="feature-card">
            <div className="feature-icon">🎧</div>
            <h2>Listening</h2>
            <p>
              Train your listening skills with realistic
              audio-based IELTS tests.
            </p>
          </article>
        </section>
      </main>

      <footer>
        ❄ © 2026 englishCentercds · IELTS Practice Platform ❄
      </footer>
    </div>
  );
}

export default App;
