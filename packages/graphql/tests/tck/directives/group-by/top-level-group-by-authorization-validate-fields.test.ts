/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { Neo4jGraphQL } from "../../../../src";
import { formatCypher, formatParams, translateQuery } from "../../utils/tck-test-utils";

describe("Group By Directive - Top Level - @authorization validate on fields", () => {
    let typeDefs: string;
    let neoSchema: Neo4jGraphQL;

    beforeAll(() => {
        typeDefs = /* GraphQL */ `
            type Movie @node {
                title: String! @authorization(validate: [{ where: { node: { title: { eq: "someTitle" } } } }])
                released: Int! @groupBy @authorization(validate: [{ where: { node: { other: { eq: 1 } } } }])
                other: Int! @groupBy
                actors: [Person!]! @relationship(type: "ACTED_IN", properties: "ActedInMovie", direction: IN)
            }
            type Person @node {
                name: String! @authorization(validate: [{ where: { node: { name: { eq: "someName" } } } }])
                born: Int! @groupBy
                actedIn: [Movie!]! @relationship(type: "ACTED_IN", properties: "ActedInMovie", direction: OUT)
            }

            type ActedInMovie @relationshipProperties {
                roles: [String!]!
                role: String!
            }
        `;

        neoSchema = new Neo4jGraphQL({
            typeDefs,
            features: {
                authorization: {
                    key: "secret",
                },
            },
        });
    });

    test("Movies grouped by released and other, only project values - auth rule on released and other applies bc of values", async () => {
        const query = /* GraphQL */ `
            {
                moviesConnection {
                    groupBy(fields: { released: true, other: true }) {
                        values {
                            released
                            other
                        }
                    }
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.other = $param1)), '@neo4j/graphql/FORBIDDEN', [])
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
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"isAuthenticated\\": false,
                \\"param1\\": 1
            }"
        `);
    });

    test("Paginated movies + grouped movies, project nodes and grouped nodes - only auth rule on title applies", async () => {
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
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param2 IS NOT NULL AND this0.title = $param2)), '@neo4j/graphql/FORBIDDEN', [])
            WITH collect({node: this0}) AS edges, count(this0) AS totalCount
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param3
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                LIMIT $param4
                WITH released, other, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  LIMIT $param5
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
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": \\"someTitle\\",
                \\"param3\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param5\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Paginated movies + grouped movies, project grouped nodes - auth rule on title applies", async () => {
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
                }
            }
        `;

        const result = await translateQuery(neoSchema, query);

        expect(formatCypher(result.cypher)).toMatchInlineSnapshot(`
            "CYPHER 5
            MATCH (this0:Movie)
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param2
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, this0.other AS other, collect({node: this0}) AS groupedNodes
                LIMIT $param3
                WITH released, other, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  LIMIT $param4
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param3\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 2,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Control", async () => {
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
              CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
              RETURN {nodes: count(DISTINCT this)} AS var0
            }
            CALL {
              MATCH (this:Movie)
              CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
              WITH DISTINCT this
              ORDER BY size(this.title) DESC
              WITH collect(this.title) AS list
              RETURN {longest: head(list)} AS var1
            }
            CALL (*) {
              MATCH (this2:Movie)
              CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param2 IS NOT NULL AND this2.title = $param2)), '@neo4j/graphql/FORBIDDEN', [])
              WITH collect({node: this2}) AS edges
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this2
                WITH *
                LIMIT $param3
                RETURN collect({node: {title: this2.title, __resolveType: 'Movie'}}) AS var3
              }
              RETURN *
            }
            RETURN {edges: var3, aggregate: {count: var0, node: {title: var1}}} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": \\"someTitle\\",
                \\"param3\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });
    test("Paginated aggregate on grouped movies - auth on title applies (within aggregate)", async () => {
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
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param2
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
                LIMIT $param3
                WITH released, other, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  LIMIT $param4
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
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param3\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Paginated aggregate on grouped movies, project nodes - auth on title applies (within aggregate and nodes projection)", async () => {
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
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param2 IS NOT NULL AND this0.title = $param2)), '@neo4j/graphql/FORBIDDEN', [])
            WITH collect({node: this0}) AS edges
            CALL (edges) {
              UNWIND edges AS edge
              WITH edge.node AS this0
              WITH *
              LIMIT $param3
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
                LIMIT $param4
                WITH released, other, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  LIMIT $param5
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released, other: other}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": \\"someTitle\\",
                \\"param3\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param4\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                },
                \\"param5\\": {
                    \\"low\\": 10,
                    \\"high\\": 0
                }
            }"
        `);
    });

    test("Aggregate operations on actors for grouped movies - auth on released, other, title, name apply", async () => {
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
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param1 IS NOT NULL AND this0.title = $param1)), '@neo4j/graphql/FORBIDDEN', [])
            CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param2 IS NOT NULL AND this0.other = $param2)), '@neo4j/graphql/FORBIDDEN', [])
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
                      CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param3 IS NOT NULL AND this4.name = $param3)), '@neo4j/graphql/FORBIDDEN', [])
                      RETURN {nodes: count(DISTINCT this4)} AS var5
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this6:ACTED_IN]-(this7:Person)
                      CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param3 IS NOT NULL AND this7.name = $param3)), '@neo4j/graphql/FORBIDDEN', [])
                      WITH DISTINCT this7
                      ORDER BY size(this7.name) DESC
                      WITH collect(this7.name) AS list
                      RETURN {shortest: last(list)} AS var8
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this9:ACTED_IN]-(this10:Person)
                      CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param3 IS NOT NULL AND this10.name = $param3)), '@neo4j/graphql/FORBIDDEN', [])
                      WITH DISTINCT this9
                      ORDER BY size(this9.role) DESC
                      WITH collect(this9.role) AS list
                      RETURN {longest: head(list)} AS var11
                    }
                    CALL (*) {
                      MATCH (this0)<-[this12:ACTED_IN]-(this13:Person)
                      CALL apoc.util.validate(NOT ($isAuthenticated = true AND ($param4 IS NOT NULL AND this13.name = $param4)), '@neo4j/graphql/FORBIDDEN', [])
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

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"isAuthenticated\\": false,
                \\"param1\\": \\"someTitle\\",
                \\"param2\\": 1,
                \\"param3\\": \\"someName\\",
                \\"param4\\": \\"someName\\"
            }"
        `);
    });
});
