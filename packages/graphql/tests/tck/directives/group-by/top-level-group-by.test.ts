/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { Neo4jGraphQL } from "../../../../src";
import { formatCypher, formatParams, translateQuery } from "../../utils/tck-test-utils";

describe("Group By Directive - Top Level", () => {
    let typeDefs: string;
    let neoSchema: Neo4jGraphQL;

    beforeAll(() => {
        typeDefs = /* GraphQL */ `
            type Movie @node {
                title: String!
                released: Int! @groupBy
                other: Int! @groupBy
                actors: [Person!]! @relationship(type: "ACTED_IN", properties: "ActedInMovie", direction: IN)
            }
            type Person @node {
                name: String!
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
        });
    });

    test("group by in top level query with node projection", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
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
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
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

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("group by in top level query with values projection", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
                    edges {
                        node {
                            title
                        }
                    }
                    groupBy(fields: { released: true }) {
                        values {
                            released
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
              RETURN collect({node: {title: this0.title, __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("group by in top level query with values projection aliased", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
                    groupBy(fields: { released: true }) {
                        v: values {
                            released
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
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}} AS var3
              }
              RETURN var3
            } AS var3
            RETURN {edges: var1, groupBy: var3} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("group by in top level query with node projection, paginated", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection(first: 2) {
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
              LIMIT $param0
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
                LIMIT $param1
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  LIMIT $param2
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

    test("group by in top level query with aggregation and node projection", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
                    groupBy(fields: { released: true }) {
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
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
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
                WITH released, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("group by in top level query with aggregation and node projection, paginated", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection(first: 2) {
                    edges {
                        node {
                            title
                        }
                    }
                    groupBy(fields: { released: true }) {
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
            WITH collect({node: this0}) AS edges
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
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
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
                WITH released, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  LIMIT $param2
                  RETURN {node: {title: this0.title}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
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

    test("group by in top level query with aggregation only", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
                    groupBy(fields: { released: true }) {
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
              RETURN collect({node: {__id: elementId(this0), __resolveType: 'Movie'}}) AS var1
            }
            WITH *, COLLECT {
              CALL (edges) {
                UNWIND edges AS edge
                WITH edge.node AS this0
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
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
                WITH released, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`"{}"`);
    });

    test("group by in top level query with aggregation only, paginated", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection(first: 2) {
                    groupBy(fields: { released: true }) {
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
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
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
                WITH released, groupedNodes, {count: var2, node: {title: var3}} AS aggregate, COLLECT {
                  UNWIND groupedNodes AS var4
                  WITH var4.node AS this0
                  LIMIT $param2
                  RETURN {node: {__id: elementId(this0)}}
                } AS groupedEdges
                RETURN {edges: groupedEdges, values: {released: released}, aggregate: aggregate} AS var5
              }
              RETURN var5
            } AS var5
            RETURN {edges: var1, groupBy: var5} AS this"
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

    test("group by with filter on inner connection field", async () => {
        const query = /* GraphQL */ `
            query {
                moviesConnection {
                    groupBy(fields: { released: true }) {
                        values {
                            released
                        }
                        edges {
                            node {
                                title
                                actorsConnection(where: { node: { name: { startsWith: "C" } } }) {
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
                WITH this0.released AS released, collect({node: this0}) AS groupedNodes
                WITH released, groupedNodes, COLLECT {
                  UNWIND groupedNodes AS var2
                  WITH var2.node AS this0
                  CALL (this0) {
                    CALL (this0) {
                      MATCH (this0)<-[this3:ACTED_IN]-(this4:Person)
                      WHERE this4.name STARTS WITH $param0
                      RETURN {nodes: count(DISTINCT this4)} AS var5
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this6:ACTED_IN]-(this7:Person)
                      WHERE this7.name STARTS WITH $param1
                      WITH DISTINCT this7
                      ORDER BY size(this7.name) DESC
                      WITH collect(this7.name) AS list
                      RETURN {shortest: last(list)} AS var8
                    }
                    CALL (this0) {
                      MATCH (this0)<-[this9:ACTED_IN]-(this10:Person)
                      WHERE this10.name STARTS WITH $param2
                      WITH DISTINCT this9
                      ORDER BY size(this9.role) DESC
                      WITH collect(this9.role) AS list
                      RETURN {longest: head(list)} AS var11
                    }
                    CALL (*) {
                      MATCH (this0)<-[this12:ACTED_IN]-(this13:Person)
                      WHERE this13.name STARTS WITH $param3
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
                RETURN {edges: groupedEdges, values: {released: released}} AS var16
              }
              RETURN var16
            } AS var16
            RETURN {edges: var1, groupBy: var16} AS this"
        `);

        expect(formatParams(result.params)).toMatchInlineSnapshot(`
            "{
                \\"param0\\": \\"C\\",
                \\"param1\\": \\"C\\",
                \\"param2\\": \\"C\\",
                \\"param3\\": \\"C\\"
            }"
        `);
    });
});
