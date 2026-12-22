
import { useEffect, useState } from "react";

export default function ChristmasDecor() {
  const [snowflakes, setSnowflakes] = useState([]);

  useEffect(() => {
    setSnowflakes(
      Array.from({ length: 65 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: Math.random() * 6 + 3,
        duration: Math.random() * 10 + 7,
        delay: Math.random() * -15,
        drift: Math.random() * 100 - 50,
      }))
    );
  }, []);

  return (
    <div className="christmas-decor">
      {/* Falling snow */}
      <div className="snowfall">
        {snowflakes.map((flake) => (
          <span
            key={flake.id}
            className="snowflake"
            style={{
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--drift": `${flake.drift}px`,
            }}
          />
        ))}
      </div>

      {/* Icicles */}
      <div className="auth-icicles">
        {Array.from({ length: 45 }, (_, i) => (
          <span
            key={i}
            className="auth-icicle"
            style={{
              left: `${(i / 45) * 100}%`,
              height: `${Math.random() * 24 + 12}px`,
              width: `${Math.random() * 7 + 4}px`,
            }}
          />
        ))}
      </div>

      {/* Christmas decorations */}
      <div className="auth-christmas-lights">
        {Array.from({ length: 12 }, (_, i) => (
          <span
            key={i}
            style={{ "--i": i }}
          />
        ))}
      </div>

      {/* Christmas tree */}
      <div className="auth-christmas-tree">
        <div className="auth-tree-star">⭐</div>
        <div className="auth-tree-icon">🎄</div>
        <div className="auth-tree-gifts">🎁 🎁</div>
      </div>
    </div>
  );
}
