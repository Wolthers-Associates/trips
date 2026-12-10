import { describe, expect, it } from "vitest";
import { airportCode, hotelName, shortPlaceName } from "./short-name";

const gru = { lat: -23.4322, lng: -46.4692 };

describe("shortPlaceName", () => {
  it("takes the code an airport picked from our list carries in its name", () => {
    expect(shortPlaceName({ name: "Araxá – Romeu Zema Airport (AAX)", lat: -19.56, lng: -46.96, types: ["airport"] })).toBe("AAX");
  });
  it("calls an airport by its code", () => {
    expect(shortPlaceName({ name: "Aeroporto Internacional de São Paulo/Guarulhos–Governador André Franco Montoro", ...gru, types: ["international_airport", "airport"] })).toBe("GRU");
    // Without Google's types, the name says it's an airport.
    expect(shortPlaceName({ name: "Aeroporto de Viracopos", lat: -23.0081, lng: -47.1376 })).toBe("VCP");
    expect(shortPlaceName({ name: "Amsterdam Airport Schiphol", lat: 52.3105, lng: 4.7683 })).toBe("AMS");
  });

  it("keeps an airport's name when it doesn't know the airport", () => {
    expect(shortPlaceName({ name: "Aeroporto de Patos de Minas", lat: -18.67, lng: -46.49, types: ["airport"] })).toBe("Aeroporto de Patos de Minas");
  });

  it("doesn't call a hotel at the airport by the airport's code", () => {
    expect(airportCode({ name: "Pullman Guarulhos Aeroporto", ...gru, town: "Guarulhos", types: ["lodging", "hotel"] })).toBeNull();
    expect(shortPlaceName({ name: "Pullman Guarulhos Aeroporto", ...gru, town: "Guarulhos", types: ["lodging", "hotel"] })).toBe("Pullman");
  });

  it("calls a hotel by its main name", () => {
    expect(shortPlaceName({ name: "Tivoli Mofarrej São Paulo", lat: -23.56, lng: -46.66, town: "São Paulo", types: ["lodging"] })).toBe("Tivoli Mofarrej");
    expect(shortPlaceName({ name: "Hotel Fazenda Recanto - Guaxupé", lat: -21.3, lng: -46.7, town: "Guaxupé", types: ["lodging"] })).toBe("Fazenda Recanto");
  });

  it("leaves a town or an address as it is", () => {
    expect(shortPlaceName({ name: "Guaxupé", lat: -21.3, lng: -46.7, types: ["locality"] })).toBe("Guaxupé");
    expect(shortPlaceName({ name: "Rua Barão de Jaguara, 1481", lat: -22.9, lng: -47.06, types: ["street_address"] })).toBe("Rua Barão de Jaguara, 1481");
  });
});

describe("hotelName", () => {
  it("keeps Hotel when one word would be all that's left", () => {
    expect(hotelName("Hotel Unique", "São Paulo")).toBe("Hotel Unique");
  });

  it("drops a trailing Hotel and anything after a dash, and keeps two words that name it", () => {
    expect(hotelName("Tivoli Mofarrej Hotel", null)).toBe("Tivoli Mofarrej");
    expect(hotelName("Ibis Styles Guarulhos Aeroporto | Accor", "Guarulhos")).toBe("Ibis Styles");
    expect(hotelName("Grand Mercure Rio de Janeiro Copacabana", null)).toBe("Grand Mercure");
    expect(hotelName("Pousada da Serra Guaxupé", "Guaxupé")).toBe("Pousada da Serra");
  });
});
