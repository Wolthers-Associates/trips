import { describe, expect, it } from "vitest";
import { mealName, retitleMeal } from "./meals";

describe("meals", () => {
  it("names a meal by when it starts: breakfast before 10:30, dinner from 18:00", () => {
    expect(mealName(7 * 60)).toBe("Breakfast");
    expect(mealName(10 * 60 + 29)).toBe("Breakfast");
    expect(mealName(10 * 60 + 30)).toBe("Lunch");
    expect(mealName(17 * 60 + 59)).toBe("Lunch");
    expect(mealName(18 * 60)).toBe("Dinner");
    expect(mealName(21 * 60)).toBe("Dinner");
  });

  it("renames a meal moved to another time, keeping its restaurant", () => {
    expect(retitleMeal("Lunch · Restaurante Fazenda", 19 * 60)).toBe("Dinner · Restaurante Fazenda");
    expect(retitleMeal("Dinner", 8 * 60)).toBe("Breakfast");
    expect(retitleMeal("Lunch with the mayor", 19 * 60)).toBe("Lunch with the mayor");
    expect(retitleMeal("Churrasco at the farm", 19 * 60)).toBe("Churrasco at the farm");
  });
});
