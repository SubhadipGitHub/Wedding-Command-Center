import { describe, expect, it } from "vitest";
import { matchPlaceByName, parseMapsLink, placeNameKey } from "./geo";

describe("parseMapsLink", () => {
  it("prefers the place's own pin over where the map was centred", () => {
    const url =
      "https://www.google.com/maps/place/Taj+Bengal/@22.5371,88.3300,17z/data=!3m1!4b1!4m9!3m8!1s0x0:0x0!8m2!3d22.5381!4d88.3326!16s";
    expect(parseMapsLink(url)).toEqual({ lat: 22.5381, lng: 88.3326 });
  });

  it("reads @lat,lng, query parameters and bare numbers", () => {
    expect(parseMapsLink("https://www.google.com/maps/@22.5726,88.3639,15z")).toEqual({ lat: 22.5726, lng: 88.3639 });
    expect(parseMapsLink("https://maps.google.com/?q=22.55,88.35")).toEqual({ lat: 22.55, lng: 88.35 });
    expect(parseMapsLink("https://www.google.com/maps/search/?api=1&query=22.55%2C88.35")).toEqual({ lat: 22.55, lng: 88.35 });
    expect(parseMapsLink(" 22.5448, 88.3426 ")).toEqual({ lat: 22.5448, lng: 88.3426 });
    expect(parseMapsLink("-33.86 151.21")).toEqual({ lat: -33.86, lng: 151.21 });
  });

  it("refuses short links, addresses and impossible numbers", () => {
    expect(parseMapsLink("https://maps.app.goo.gl/abcDEF123")).toBeNull();
    expect(parseMapsLink("1 Belvedere Road, Alipore")).toBeNull();
    expect(parseMapsLink("95.1, 88.3")).toBeNull();
    expect(parseMapsLink("")).toBeNull();
  });
});

describe("matching a hotel to a Transport stop", () => {
  const stops = [{ name: "Taj Bengal Kolkata" }, { name: "The ORB" }, { name: "Howrah Station" }];

  it("ignores case, punctuation and the word hotel", () => {
    expect(placeNameKey("Hotel O.R.B.")).toBe("o r b");
    expect(matchPlaceByName("ORB Hotel", stops)).toEqual({ name: "The ORB" });
  });

  it("falls back to one name containing the other", () => {
    expect(matchPlaceByName("Taj Bengal", stops)).toEqual({ name: "Taj Bengal Kolkata" });
    expect(matchPlaceByName("Hyatt Regency", stops)).toBeNull();
    expect(matchPlaceByName("", stops)).toBeNull();
  });
});
