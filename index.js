// ── WMO Weather Code Lookup ───────────────────────────────────────────────────
/**
 * Converts a WMO weather code into a description and emoji icon.
 * @param {number} code - WMO weather code from Open-Meteo API
 * @returns {{ description: string, icon: string }}
 */
function getWeatherDescription(code) {
    if (code === 0)                   return { description: "Clear sky",     icon: "☀️" };
    if ([1, 2, 3].includes(code))    return { description: "Partly cloudy", icon: "⛅" };
    if ([45, 48].includes(code))     return { description: "Foggy",         icon: "🌫️" };
    if ([51, 53, 55].includes(code)) return { description: "Drizzle",       icon: "🌦️" };
    if ([61, 63, 65].includes(code)) return { description: "Rain",          icon: "🌧️" };
    if ([71, 73, 75].includes(code)) return { description: "Snow",          icon: "❄️" };
    if ([80, 81, 82].includes(code)) return { description: "Rain showers",  icon: "🌦️" };
    if (code === 95)                  return { description: "Thunderstorm",  icon: "⛈️" };
    return { description: "Unknown", icon: "🌡️" };
}

// ── Geocoding ─────────────────────────────────────────────────────────────────
/**
 * Converts city name to latitude and longitude using Open-Meteo Geocoding API.
 * Returns null if the city is not found.
 * @param {string} city - City name entered by the user
 * @returns {Promise<{name, country, latitude, longitude}|null>}
 */
async function getCoordinates(city) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Geocoding request failed.");

    const data = await response.json();
    if (!data.results || data.results.length === 0) return null;

    const { name, country, latitude, longitude } = data.results[0];
    return { name, country, latitude, longitude };
}

// ── Weather Fetch ─────────────────────────────────────────────────────────────
/**
 * Fetches current weather and 5-day forecast from Open-Meteo using coordinates.
 * @param {number} lat - Latitude
 * @param {number} lon - Longitude
 * @returns {Promise<Object>} Raw JSON response from Open-Meteo
 */
async function getWeather(lat, lon) {
    const params = [
        `latitude=${lat}`,
        `longitude=${lon}`,
        "current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code",
        "daily=temperature_2m_max,temperature_2m_min,weather_code,uv_index_max",
        "timezone=auto"
    ].join("&");

    const url = `https://api.open-meteo.com/v1/forecast?${params}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Weather request failed.");

    return response.json();
}

// ── Display: Current Weather ──────────────────────────────────────────────────
/**
 * Updates the hero section and stats row with current weather data.
 * @param {Object} data     - Full Open-Meteo API response
 * @param {string} cityName - City name from geocoding
 * @param {string} country  - Country name from geocoding
 */
function displayCurrentWeather(data, cityName, country) {
    const current = data.current;
    const { description, icon } = getWeatherDescription(current.weather_code);

    // Hero section
    document.getElementById("hero-icon").textContent = icon;
    document.getElementById("city-name").textContent = `${cityName}, ${country}`;
    document.getElementById("temperature").textContent = `${Math.round(current.temperature_2m)}°C`;
    document.getElementById("description").textContent = description;

    // Stats row
    document.getElementById("humidity").textContent = `${current.relative_humidity_2m}%`;
    document.getElementById("wind-speed").textContent = `${current.wind_speed_10m} km/h`;
    const uvIndex = data.daily?.uv_index_max?.[0];
    document.getElementById("uv-index").textContent = uvIndex !== undefined ? uvIndex : "N/A";

    // Reveal sections
    document.getElementById("hero").classList.remove("hidden");
    document.getElementById("stats").classList.remove("hidden");
}

// ── Display: 5-Day Forecast ───────────────────────────────────────────────────
/**
 * Builds and renders the 5-day forecast cards into the forecast grid.
 * @param {Object} daily - The daily property from the Open-Meteo response
 */
function displayForecast(daily) {
    const grid = document.getElementById("forecast-grid");
    grid.innerHTML = "";

    for (let i = 0; i < 5; i++) {
        const date = new Date(daily.time[i] + "T00:00:00");
        const dayName = date.toLocaleDateString("en-GB", { weekday: "short" });

        const { icon } = getWeatherDescription(daily.weather_code[i]);
        const high = Math.round(daily.temperature_2m_max[i]);
        const low  = Math.round(daily.temperature_2m_min[i]);

        const card = document.createElement("div");
        card.className = "forecast-day";
        card.innerHTML = `
            <p class="forecast-day-name">${dayName}</p>
            <div class="forecast-icon">${icon}</div>
            <div class="forecast-temps">
                <span class="forecast-high">${high}°C</span>
                <span class="forecast-low">${low}°C</span>
            </div>
        `;
        grid.appendChild(card);
    }

    document.getElementById("forecast-section").classList.remove("hidden");
}

// ── Error Handling ────────────────────────────────────────────────────────────
/**
 * Shows an error message and hides weather sections.
 * @param {string} message - Error text to display
 */
function showError(message) {
    const el = document.getElementById("error-msg");
    el.textContent = message;
    el.classList.add("visible");

    document.getElementById("hero").classList.add("hidden");
    document.getElementById("stats").classList.add("hidden");
    document.getElementById("forecast-section").classList.add("hidden");
}

/**
 * Clears the error message banner.
 */
function clearError() {
    const el = document.getElementById("error-msg");
    el.textContent = "";
    el.classList.remove("visible");
}

// ── Loading State ─────────────────────────────────────────────────────────────
/**
 * Shows or hides the loading indicator during API requests.
 * @param {boolean} visible - True to show, false to hide
 */
function showLoading(visible) {
    const el = document.getElementById("loading");
    visible ? el.classList.remove("hidden") : el.classList.add("hidden");
}

// ── Main Search Handler ───────────────────────────────────────────────────────
/**
 * Triggered by the Search button or Enter key.
 * Runs geocoding → weather fetch → display.
 */
async function handleSearch() {
    const input = document.getElementById("search-input");
    const city = input.value.trim();

    if (!city) { showError("Please enter a city name."); return; }

    clearError();
    showLoading(true);

    try {
        // Step 1: Get coordinates for the city
        const location = await getCoordinates(city);
        if (!location) {
            showError(`City "${city}" not found. Please check the spelling and try again.`);
            return;
        }

        // Step 2: Fetch weather data
        const weatherData = await getWeather(location.latitude, location.longitude);

        // Step 3: Display results
        displayCurrentWeather(weatherData, location.name, location.country);
        displayForecast(weatherData.daily);

    } catch (err) {
        showError("Something went wrong. Please check your connection and try again.");
        console.error(err);
    } finally {
        showLoading(false);
    }
}

// ── Enter key triggers search ─────────────────────────────────────────────────
document.getElementById("search-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSearch();
});