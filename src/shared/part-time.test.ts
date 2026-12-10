import { describe, expect, it } from "vitest";
import { isPartTimeRole } from "./part-time.ts";

const role = (text: string) => isPartTimeRole("internship", [text]);

describe("isPartTimeRole", () => {
  it("finds part-time and working-student roles in English, German and Greek", () => {
    for (const text of [
      "Part-time internship, approximately 20hrs per week.",
      "Working Student Data Engineer",
      "Student Worker - Software Engineer",
      "Werkstudentin Softwareentwicklung",
      "Praktikum in Teilzeit, 20 Std./Woche",
      "20 Stunden pro Woche",
      "Studentische Hilfskraft (m/w/d)",
      "Πρακτική άσκηση μερικής απασχόλησης",
      "16-20 hours weekly alongside your studies",
      "parttime role in Glostrup",
    ])
      expect(role(text), text).toBe(true);
  });

  it("ignores full-time roles, other hours and other types", () => {
    for (const text of [
      "12-week full-time summer internship, 40 hours per week.",
      "Part-time or full-time, your choice.",
      "Full-time or part-time.",
      "This is not a part-time role.",
      "Part-time students are not eligible.",
      "Mentoring 10 hours per week alongside the project.",
      "8-week programme with 20 hours of training.",
      "25-30 hours per week",
    ])
      expect(role(text), text).toBe(false);
    expect(isPartTimeRole("conference", ["Part-time"])).toBe(false);
  });
});
