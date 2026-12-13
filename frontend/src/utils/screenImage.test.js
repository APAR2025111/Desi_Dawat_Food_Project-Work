import test from "node:test";
import assert from "node:assert/strict";
import { screenImageProps } from "./screenImage.js";
test("only our public upload images get responsive preview URLs", () => {
 const props = screenImageProps("https://api.example/uploads/food.png","https://api.example/api","https://api.example");
 assert.match(props.srcSet,/width=480 480w/);assert.match(props.srcSet,/width=1440 1440w/);
 for (const src of ["/images/LOGO.jpeg","/images/qr-codes/payment.jpeg","https://other.example/uploads/food.png","https://api.example/uploads/private.pdf"]) {
  assert.deepEqual(screenImageProps(src,"https://api.example/api","https://api.example"),{src});
 }
});
