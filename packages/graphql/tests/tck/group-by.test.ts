/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { Neo4jGraphQL } from "../../src";
import { formatCypher, formatParams, translateQuery } from "./utils/tck-test-utils";

describe("GroupBy query field tests", () => {
    let typeDefs: string;
    let neoSchema: Neo4jGraphQL;

    beforeAll(() => {
        typeDefs = /* GraphQL */ `
            type Movie @node @mutation(operations: []) {
                title: String!
                #@authorization(filter: [{ where: { node: { title: { eq: "$jwt.sub" } } } }])
                released: Int! @groupBy
                other: Int! @groupBy
                actors: [Person!]! @relationship(type: "ACTED_IN", properties: "ActedInMovie", direction: IN)
            }
            type Person @node @mutation(operations: []) {
                name: String!
                born: Int! @groupBy
                actedIn: [Movie!]! @relationship(type: "ACTED_IN", properties: "ActedInMovie", direction: OUT)
                directed: [Movie!]! @relationship(type: "DIRECTED", direction: OUT)
            }

            type ActedInMovie @relationshipProperties {
                roles: [String!]!
                role: String!
            }
        `;

        neoSchema = new Neo4jGraphQL({
            typeDefs,
        });
    });

    test("Single selection, Movie by title", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 2) {
                    groupBy(fields: { released: true, other: true }) {
                        edges {
                            node {
                                title
                            }
                        }
                    }
                    edges {
                        node {
                            title
                        }
                        cursor
                    }
                    pageInfo {
                        hasNextPage
                        endCursor
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges, count(this0) AS totalCount
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param0
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                LIMIT $param1
                WITH released, other, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  LIMIT $param2
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, totalCount: totalCount, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param1\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param2\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                }
            }"
        `);
    });
    // eslint-disable-next-line jest/no-disabled-tests
    test.skip("Paginated single selection, Movie by title", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 10) {
                    edges {
                        node {
                            title
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param0
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            RETURN {edges: var1} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Next page single selection, Movie by title", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 10, after: "10", sort: { title: ASC }) {
                    edges {
                        node {
                            title
                        }
                    }
                    groupBy(fields: { released: true }) {
                        edges {
                            node {
                                title
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              ORDER BY this0.title ASC
              SKIP $param0
              LIMIT $param1
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                ORDER BY this0.title ASC
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
                SKIP $param2
                LIMIT $param3
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  ORDER BY this0.title ASC
                  SKIP $param4
                  LIMIT $param5
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param1\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param2\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param3\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param5\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Aggregate Movies and select", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 10) {
                    aggregate {
                        count {
                            nodes
                        }
                        node {
                            title {
                                longest
                            }
                        }
                    }
                    edges {
                        node {
                            title
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            CALL {
              MATCH (this:Movie)
              RETURN {nodes: count(DISTINCT this)} AS var0
            }
            CALL {
              MATCH (this:Movie)
              WITH DISTINCT this
              ORDER BY size(this.title) DESC
              WITH collect(this.title) AS list
              RETURN {longest: head(list)} AS var1
            }
            CALL (*) {
              MATCH (this2:Movie)
              WITH collect({node: this2}) AS edges
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this2
                WITH *
                LIMIT $param0
                RETURN collect({node: {title: this2.title, __resolveType: 'Movie'}}) AS var3
              }
              RETURN *
            }
            RETURN {edges: var3, aggregate: {count: var0, node: {title: var1}}} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Aggregate Movies with pagination", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 10) {
                    groupBy(fields: { released: true, other: true }) {
                        aggregate {
                            count {
                                nodes
                            }
                            node {
                                title {
                                    longest
                                }
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                CALL (groupedNodes) {
                  WITH *
                  RETURN {nodes: size(groupedNodes)} AS var2
                }
                CALL (groupedNodes) {
                  UNWIND groupedNodes AS edge
                  WITH edge.node AS this0
                  WITH DISTINCT this0
                  ORDER BY size(this0.title) DESC
                  WITH collect(this0.title) AS list
                  RETURN {longest: head(list)} AS var3
                }
                WITH *
                LIMIT $param1
                WITH released, other, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  LIMIT $param2
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param1\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param2\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    // OK
    test("Aggregate Movies with pagination and select", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection(first: 10, after: "20", sort: { title: ASC }) {
                    groupBy(fields: { released: true, other: true }) {
                        values {
                            released
                            other
                        }
                        edges {
                            node {
                                title
                                released
                            }
                        }
                        aggregate {
                            count {
                                nodes
                            }
                            node {
                                title {
                                    longest
                                }
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              ORDER BY this0.title ASC
              SKIP $param0
              LIMIT $param1
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                ORDER BY this0.title ASC
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                CALL (groupedNodes) {
                  WITH *
                  RETURN {nodes: size(groupedNodes)} AS var2
                }
                CALL (groupedNodes) {
                  UNWIND groupedNodes AS edge
                  WITH edge.node AS this0
                  WITH DISTINCT this0
                  ORDER BY size(this0.title) DESC
                  WITH collect(this0.title) AS list
                  RETURN {longest: head(list)} AS var3
                }
                WITH *
                SKIP $param2
                LIMIT $param3
                WITH released, other, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  ORDER BY this0.title ASC
                  SKIP $param4
                  LIMIT $param5
                  RETURN {node: {title: this0.title, released: this0.released}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param1\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param2\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param3\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 0,
                    \\"high\\": 0
                },
                \\"param5\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    // TODO: add values to groupby response type
    test("Aggregate Movies by actors", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true, other: true }) {
                        values {
                            released
                            other
                        }
                        edges {
                            node {
                                title
                                actorsConnection {
                                    aggregate {
                                        count {
                                            nodes
                                        }
                                        edge {
                                            role {
                                                longest
                                            }
                                        }
                                        node {
                                            name {
                                                shortest
                                            }
                                        }
                                    }
                                    edges {
                                        node {
                                            name
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                WITH released, other, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  CALL (this0) {
                    CALL (this0) {
                      MATCH (this0)<-[this3:ACTED_IN]-(this4:Person)
                      RETURN {nodes: count(DISTINCT this4)} AS var5
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this6:ACTED_IN]-(this7:Person)
                      WITH DISTINCT this7
                      ORDER BY size(this7.name) DESC
                      WITH collect(this7.name) AS list
                      RETURN {shortest: last(list)} AS var8
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this9:ACTED_IN]-(this10:Person)
                      WITH DISTINCT this9
                      ORDER BY size(this9.role) DESC
                      WITH collect(this9.role) AS list
                      RETURN {longest: head(list)} AS var11
                    }
                    CALL (*) {
                      MATCH (this0)<-[this12:ACTED_IN]-(this13:Person)
                      WITH collect({node: this13, relationship: this12}) AS edges
                      CALL (edges) {
                        UNWIND edges AS edge
                        WITH edge.node AS this13, edge.relationship AS this12
                        RETURN collect({node: {name: this13.name, __resolveType: 'Person'}}) AS var14
                      }
                      RETURN *
                    }
                    RETURN {edges: var14, aggregate: {count: var5, node: {name: var8}, edge: {role: var11}}} AS var15
                  }
                  RETURN {node: {title: this0.title, actorsConnection: var15}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}} AS var16
              }
              RETURN var16
            } AS var16
            RETURN {edges: var1, groupBy: var16} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("Group by a field with @alias that is not selected in the node", async () => {
        const aliasedNeoSchema = new Neo4jGraphQL({
            typeDefs: /* GraphQL */ `
                type Movie @node @mutation(operations: []) {
                    title: String!
                    released: Int! @groupBy @alias(property: "year")
                }
            `,
        });
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true }) {
                        edges {
                            node {
                                title
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(aliasedNeoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.year AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);
    });

    test("Group by a field with @alias that is selected in the node", async () => {
        const aliasedNeoSchema = new Neo4jGraphQL({
            typeDefs: /* GraphQL */ `
                type Movie @node @mutation(operations: []) {
                    title: String!
                    released: Int! @groupBy @alias(property: "year")
                }
            `,
        });
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true }) {
                        values {
                            released
                        }
                        edges {
                            node {
                                title
                                released
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(aliasedNeoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.year AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  RETURN {node: {title: this0.title, released: released}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);
    });

    test("Group by a field with @alias and a field with @cypher, selected in the node", async () => {
        const aliasedNeoSchema = new Neo4jGraphQL({
            typeDefs: /* GraphQL */ `
                type Movie @node @mutation(operations: []) {
                    title: String!
                    released: Int! @groupBy @alias(property: "year")
                    runsUntil: Int! @groupBy @cypher(statement: "RETURN 2020 AS x", columnName: "x")
                }
            `,
        });
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true, runsUntil: true }) {
                        values {
                            released
                            runsUntil
                        }
                        edges {
                            node {
                                title
                                released
                                runsUntil
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(aliasedNeoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                CALL (this0) {
                  CALL (this0) {
                    WITH this0 AS this
                    RETURN 2020 AS x
                  }
                  WITH x AS this2
                  RETURN this2 AS var3
                }
                WITH this0.year AS released, var3 AS runsUntil, collect({node: this0}) AS groupedNodes
                WITH released, runsUntil, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  RETURN {node: {title: this0.title, released: released, runsUntil: runsUntil}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, runsUntil: runsUntil}} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);
    });

    test("Group by a field with @alias and a field with @cypher not in query groupBy, selected in the node", async () => {
        const aliasedNeoSchema = new Neo4jGraphQL({
            typeDefs: /* GraphQL */ `
                type Movie @node @mutation(operations: []) {
                    title: String!
                    released: Int! @groupBy @alias(property: "year")
                    runsUntil: Int! @groupBy @cypher(statement: "RETURN 2020 AS x", columnName: "x")
                }
            `,
        });
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true }) {
                        values {
                            released
                            runsUntil
                        }
                        edges {
                            node {
                                title
                                released
                                runsUntil
                            }
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(aliasedNeoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.year AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  CALL (this0) {
                    CALL (this0) {
                      WITH this0 AS this
                      RETURN 2020 AS x
                    }
                    WITH x AS this3
                    RETURN this3 AS var4
                  }
                  RETURN {node: {title: this0.title, released: released, runsUntil: var4}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);
    });
});
