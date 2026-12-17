/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { Neo4jGraphQL } from "../../src";
import { createBearerToken } from "../utils/create-bearer-token";
import { formatCypher, translateQuery } from "./utils/tck-test-utils";

// Relate (embedded openCypher database) reports its version as "<version>-relate" and does not support APOC
const RELATE_VERSION = "2026.10-relate";

describe("Relate (no APOC)", () => {
    const secret = "secret";
    let neoSchema: Neo4jGraphQL;

    const typeDefs = /* GraphQL */ `
        type Movie @node {
            title: String!
            ratings: [Float!]
            views: Int
            released: DateTime
        }

        type Post @authorization(filter: [{ where: { node: { owner: { eq: "$jwt.sub" } } } }]) @node {
            owner: String!
        }

        type Secret @authorization(validate: [{ where: { node: { owner: { eq: "$jwt.sub" } } } }]) @node {
            owner: String!
        }
    `;

    beforeAll(() => {
        neoSchema = new Neo4jGraphQL({ typeDefs, features: { authorization: { key: secret } } });
    });

    test("array and math operators are translated without APOC NULL and overflow checks", async () => {
        const query = /* GraphQL */ `
            mutation {
                updateMovies(update: { ratings: { push: 1.0 }, views: { add: 1 } }) {
                    movies {
                        title
                        released
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query, { neo4jVersion: RELATE_VERSION });

        expect(result.cypher).not.toContain("apoc");
        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this:Movie)
            WITH *
            SET
              this.ratings = (coalesce(this.ratings, []) + $param0),
              this.views = (this.views + $param1)
            WITH this
            RETURN this { .title, .released } AS this"
        `);
    });

    test("pop is translated without APOC NULL check", async () => {
        const query = /* GraphQL */ `
            mutation {
                updateMovies(update: { ratings: { pop: 1 } }) {
                    movies {
                        title
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query, { neo4jVersion: RELATE_VERSION });

        expect(result.cypher).not.toContain("apoc");
        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this:Movie)
            WITH *
            SET this.ratings = this.ratings[0..-$param0]
            WITH this
            RETURN this { .title } AS this"
        `);
    });

    test("@authorization filter rules do not need APOC", async () => {
        const query = /* GraphQL */ `
            query {
                posts {
                    owner
                }
            }
        `;

        const token = createBearerToken(secret, { sub: "alice" });
        const result = await translateQuery(neoSchema, query, { token, neo4jVersion: RELATE_VERSION });

        expect(result.cypher).not.toContain("apoc");
    });

    test("@authorization validate rules throw a descriptive error", async () => {
        const query = /* GraphQL */ `
            query {
                secrets {
                    owner
                }
            }
        `;

        const token = createBearerToken(secret, { sub: "alice" });
        await expect(translateQuery(neoSchema, query, { token, neo4jVersion: RELATE_VERSION })).rejects.toThrow(
            "@authorization validate rules require APOC (apoc.util.validate), which is not available on Relate (2026.10-relate). Use @authorization filter rules instead, or enforce this rule in your application."
        );
    });
});
