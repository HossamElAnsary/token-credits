import { expect, test } from "vitest";

import { announce, hangUpAll, listening, subscribe } from "./changes.server";

test("an announcement reaches everyone who listens", () => {
  const heard: string[] = [];
  const leaveA = subscribe(() => heard.push("a"));
  const leaveB = subscribe(() => heard.push("b"));

  announce();

  expect(heard).toEqual(["a", "b"]);
  leaveA();
  leaveB();
});

test("someone who left hears nothing more", () => {
  const heard: string[] = [];
  const leaveA = subscribe(() => heard.push("a"));
  const leaveB = subscribe(() => heard.push("b"));
  expect(listening()).toBe(2);

  leaveA();
  announce();

  expect(heard).toEqual(["b"]);
  expect(listening()).toBe(1);
  leaveB();
  expect(listening()).toBe(0);
});

test("a listener that fails does not silence the others", () => {
  const heard: string[] = [];
  const leaveA = subscribe(() => {
    throw new Error("this line is broken");
  });
  const leaveB = subscribe(() => heard.push("b"));

  announce();

  expect(heard).toEqual(["b"]);
  leaveA();
  leaveB();
});

test("a change and the server stopping are told apart", () => {
  const heard: string[] = [];
  const leave = subscribe((message) => heard.push(message));

  announce();
  hangUpAll();

  expect(heard).toEqual(["changed", "closing"]);
  leave();
});
