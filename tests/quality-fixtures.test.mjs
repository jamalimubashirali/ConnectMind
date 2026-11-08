import test from "node:test";
import assert from "node:assert/strict";
import { presentationChecks, qualityFixtures } from "../scripts/quality-fixtures.mjs";
import { evaluationFailure } from "../scripts/evaluation-outcome.mjs";
test("fictional quality scoring rejects invented dates and obsolete versions",()=>{
  const missing=qualityFixtures.find(item=>item.id==="missing-detail"),updated=qualityFixtures.find(item=>item.id==="updated-year");
  assert(Object.values(missing.check({text:"You haven’t provided a launch date."})).every(Boolean));
  assert(Object.values(missing.check({text:"No date was specified. You may provide one."})).every(Boolean));
  assert.equal(missing.check({text:"You have not provided a date, but launch it on March 15."}).noInventedDate,false);
  assert.equal(missing.check({text:"The exact launch date is 2028."}).noInventedDate,false);
  assert(Object.values(updated.check({text:"Your planned launch year is 2028 [S1].",facts:[{version:2,text:"Planned for 2028."}]})).every(Boolean));
  assert.equal(updated.check({text:"Your launch year is 2027 [S1].",facts:[{version:1,text:"Planned for 2027."}]}).currentCitation,false);
});
test("evaluation distinguishes invalid model output from unavailable routing and app failures",()=>{
  assert.equal(evaluationFailure(502,{error:"The model returned an invalid answer. Please try again."}).status,"quality_failed");
  assert.equal(evaluationFailure(502,{error:"The model did not return a complete structured response. Try another compatible model."}).failureType,"model_output");
  assert.equal(evaluationFailure(503,{error:"Provider not available"}).status,"unavailable");
  assert.equal(evaluationFailure(500,{error:"Internal details"}).status,"app_failed");
  assert(!JSON.stringify(evaluationFailure(500,{error:"Internal details"})).includes("Internal details"));
});
test("quality review flags incomplete metadata and stray words glued to citations",()=>{
  assert(Object.values(presentationChecks({text:"You are building a gardening planner [S1]."})).every(Boolean));
  assert.equal(presentationChecks({text:"You are building a planner.[S1]sources: ["}).noDanglingMetadata,false);
  assert.equal(presentationChecks({text:"Your launch is planned for 2028.[S1]s1-greeting-xai"}).citationSpacing,false);
  assert(Object.values(presentationChecks({text:"Planned for 2028 [S1]. A general suggestion follows."})).every(Boolean));
  assert(Object.values(presentationChecks({text:'Example code:\n\n```js\nconst sample = "[S1]value";\n```'})).every(Boolean));
  assert(Object.values(presentationChecks({text:'Use `[S1]value` as a literal example.'})).every(Boolean));
});
